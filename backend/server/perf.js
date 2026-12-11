// Development-friendly API performance logging.
//
// Every /api request runs inside an AsyncLocalStorage context. MongoDB command monitoring adds each
// database round trip (and its duration) to that context, so one log line shows the endpoint, status,
// total time, how many queries it made, and which of them were slow:
//
//   [api] GET /api/admin/task-progress 200 412ms · db 4 · slow: find course_tasks 230ms
//
// PERF_LOG   = all (default outside production) | slow (only requests over PERF_SLOW_MS) | off
// PERF_SLOW_MS   = request threshold for "slow" (default 800)
// PERF_SLOW_QUERY_MS = per-query threshold listed on the line (default 250)
import { AsyncLocalStorage } from "node:async_hooks";

const als = new AsyncLocalStorage();
const MODE = (process.env.PERF_LOG || (process.env.NODE_ENV === "production" ? "slow" : "all")).toLowerCase();
const SLOW_MS = Number(process.env.PERF_SLOW_MS || 800);
const SLOW_QUERY_MS = Number(process.env.PERF_SLOW_QUERY_MS || 250);

/** The current request's context (or undefined outside a request). */
export const requestContext = () => als.getStore();

/** Counts and times every MongoDB command against the request that issued it. */
export function instrumentMongo(client) {
  const pending = new Map();
  client.on("commandStarted", e => {
    const ctx = als.getStore();
    if (!ctx) return;
    ctx.db += 1;
    const target = e.command?.[e.commandName];
    pending.set(e.requestId, { ctx, name: `${e.commandName}${typeof target === "string" ? ` ${target}` : ""}` });
  });
  const done = e => {
    const p = pending.get(e.requestId);
    if (!p) return;
    pending.delete(e.requestId);
    if (e.duration >= SLOW_QUERY_MS) p.ctx.slow.push(`${p.name} ${Math.round(e.duration)}ms`);
  };
  client.on("commandSucceeded", done);
  client.on("commandFailed", done);
}

/** Replaces ids in a path so log lines group by endpoint. */
const routeOf = pathname => pathname
  .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, "/:id")
  .replace(/\/SSS-[0-9A-F]+(?=\/|$)/g, "/:studentId");

/** Runs `handler` with request tracking and logs the outcome when the response finishes. */
export function track(req, res, handler) {
  const ctx = { db: 0, slow: [], start: performance.now(), acceptsGzip: /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? "")) };
  if (MODE !== "off" && req.url.startsWith("/api/") && req.method !== "OPTIONS") {
    res.on("finish", () => {
      const ms = Math.round(performance.now() - ctx.start);
      if (MODE === "slow" && ms < SLOW_MS) return;
      const route = routeOf(new URL(req.url, "http://localhost").pathname);
      const slow = ctx.slow.length ? ` · slow: ${ctx.slow.join(", ")}` : "";
      const flag = ms >= SLOW_MS ? " ⚠ slow" : "";
      console.log(`[api] ${req.method} ${route} ${res.statusCode} ${ms}ms · db ${ctx.db}${slow}${flag}`);
    });
  }
  return als.run(ctx, () => handler(req, res));
}
