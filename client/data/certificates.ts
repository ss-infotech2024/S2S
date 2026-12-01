/**
 * Certificate distribution photos from `public/Certificate Distribution/`.
 *
 * `n` is the photo's position when the folder is sorted by file name; resized
 * WebP copies live in `optimized/cert-<nn>-sm.webp` / `-md.webp`. Near-duplicate
 * shots of the same hand-over are left out on purpose. The photos carry no
 * names, so captions stay generic. Photo 7 is intentionally not shown.
 */

export interface CertificatePhoto {
  n: number;
  file: string;
  width: number;
  height: number;
}

const DIR = "/Certificate Distribution";

const photos: CertificatePhoto[] = [
  { n: 9, file: "WhatsApp Image 2026-11-26 at 10.36.41 AM.jpeg", width: 1472, height: 1472 },
  { n: 1, file: "WhatsApp Image 2026-11-26 at 10.36.36 AM.jpeg", width: 960, height: 1280 },
  { n: 3, file: "WhatsApp Image 2026-11-26 at 10.36.37 AM (2).jpeg", width: 960, height: 1280 },
  { n: 12, file: "WhatsApp Image 2026-11-26 at 10.36.43 AM (1).jpeg", width: 1280, height: 1280 },
  { n: 5, file: "WhatsApp Image 2026-11-26 at 10.36.38 AM.jpeg", width: 1200, height: 1600 },
  { n: 10, file: "WhatsApp Image 2026-11-26 at 10.36.42 AM (1).jpeg", width: 1280, height: 1280 },
  { n: 2, file: "WhatsApp Image 2026-11-26 at 10.36.37 AM (1).jpeg", width: 960, height: 1280 },
  { n: 13, file: "WhatsApp Image 2026-11-26 at 10.36.43 AM (2).jpeg", width: 1280, height: 1280 },
  { n: 6, file: "WhatsApp Image 2026-11-26 at 10.36.39 AM.jpeg", width: 1200, height: 1600 },
  { n: 11, file: "WhatsApp Image 2026-11-26 at 10.36.42 AM.jpeg", width: 1280, height: 1280 },
  { n: 4, file: "WhatsApp Image 2026-11-26 at 10.36.37 AM.jpeg", width: 960, height: 1280 },
  { n: 15, file: "WhatsApp Image 2026-11-26 at 10.36.44 AM (1).jpeg", width: 1280, height: 1280 },
  { n: 8, file: "WhatsApp Image 2026-11-26 at 10.36.40 AM.jpeg", width: 1200, height: 1600 },
  { n: 16, file: "WhatsApp Image 2026-11-26 at 10.36.44 AM (2).jpeg", width: 1280, height: 1280 },
  { n: 20, file: "WhatsApp Image 2026-11-26 at 10.36.45 AM.jpeg", width: 1472, height: 1472 },
];

const pad = (n: number) => String(n).padStart(2, "0");

export const certificatePhotos = photos.map((p, i) => ({
  ...p,
  sm: `${DIR}/optimized/cert-${pad(p.n)}-sm.webp`.replace(/ /g, "%20"),
  md: `${DIR}/optimized/cert-${pad(p.n)}-md.webp`.replace(/ /g, "%20"),
  // Original file names contain spaces and parentheses
  original: encodeURI(`${DIR}/${p.file}`),
  alt: `Certificate distribution at SS Training Center — learner receiving a course completion certificate (photo ${i + 1})`,
}));
