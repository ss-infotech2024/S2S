// File storage for learning videos, thumbnails and video resources.
//
// Local disk today (LEARNING_STORAGE_DIR, default ./uploads/learning); the interface — put / stat /
// read / remove by key — is what a cloud/CDN driver would implement later, so routes never touch paths.
// Files are always streamed: nothing is ever read fully into memory.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";

export class StorageError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const isZip = b => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
const isOle = b => b.length >= 4 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0; // legacy .doc/.xls/.ppt
const isText = b => b.length > 0 && !b.includes(0);

/** Signatures of the formats we accept, checked on the first bytes (not trusting the Content-Type). */
const SNIFFERS = {
  // Video resources (learning materials)
  "application/pdf": b => b.length >= 5 && b.toString("latin1", 0, 5) === "%PDF-",
  "application/zip": isZip,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": isZip,
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": isZip,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": isZip,
  "application/msword": isOle,
  "application/vnd.ms-powerpoint": isOle,
  "application/vnd.ms-excel": isOle,
  "text/plain": isText,
  "text/csv": isText,
  "video/mp4": b => b.length >= 12 && b.toString("latin1", 4, 8) === "ftyp",
  "video/webm": b => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  "image/png": b => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": b => b.length >= 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

export function createLocalStorage(root = process.env.LEARNING_STORAGE_DIR || "./uploads/learning") {
  const base = path.resolve(root);
  fs.mkdirSync(base, { recursive: true });
  const fileOf = key => {
    if (!/^[a-z0-9-]+\/[a-f0-9-]+$/i.test(key)) throw new StorageError("Invalid file key", 400);
    return path.join(base, key);
  };

  /**
   * Streams `source` (an incoming request) to storage under `key`, enforcing the type and size.
   * Writes to a temporary file first, so a failed or aborted upload never replaces a good file.
   */
  async function put(source, key, { mime, maxBytes, declaredBytes }) {
    const sniff = SNIFFERS[mime];
    if (!sniff) throw new StorageError("This file type is not allowed.", 415);
    if (declaredBytes && declaredBytes > maxBytes) throw new StorageError(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`, 413);
    const target = fileOf(key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temp = `${target}.${crypto.randomBytes(6).toString("hex")}.part`;
    let size = 0;
    let head = Buffer.alloc(0);
    let checked = false;
    const guard = new Transform({
      transform(chunk, _enc, done) {
        size += chunk.length;
        if (size > maxBytes) return done(new StorageError(`The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.`, 413));
        if (!checked) {
          head = Buffer.concat([head, chunk]);
          if (head.length >= 16) {
            checked = true;
            if (!sniff(head)) return done(new StorageError("The file content doesn't match its type (expected " + mime + ").", 415));
          }
        }
        done(null, chunk);
      },
      flush(done) {
        if (!checked && !sniff(head)) return done(new StorageError("The file is empty or not a valid " + mime + " file.", 415));
        done();
      },
    });
    try {
      await pipeline(source, guard, fs.createWriteStream(temp));
      await fs.promises.rename(temp, target);
      return { key, size, mime };
    } catch (error) {
      await fs.promises.rm(temp, { force: true });
      if (error instanceof StorageError) throw error;
      throw new StorageError("The upload was interrupted. Please try again.", 400);
    }
  }

  async function stat(key) {
    try { return await fs.promises.stat(fileOf(key)); } catch { return null; }
  }
  /** A read stream for the whole file or a byte range (inclusive). */
  const read = (key, range) => fs.createReadStream(fileOf(key), range ?? undefined);
  const remove = key => fs.promises.rm(fileOf(key), { force: true });

  return { put, stat, read, remove, root: base };
}

/** Parses a single "bytes=start-end" Range header against a file size. null = no/invalid range. */
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? "").trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") { // suffix: last N bytes
    start = Math.max(0, size - Number(m[2]));
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) return { unsatisfiable: true };
  return { start, end };
}
