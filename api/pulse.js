const { timingSafeEqual } = require("node:crypto");
const { nameFor, aggregate, dayNow, prefix } = require("../lib/counts.js");
const origin = "https://ghosted-bay.vercel.app";

function authorized(header, key) {
  if (!key || key.length < 24 || !header) return false;
  const a = Buffer.from(header), b = Buffer.from("Bearer " + key);
  return a.length === b.length && timingSafeEqual(a,b);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  const fail = code => res.status(code).end();
  if (req.method !== "POST") return fail(405);
  if (req.headers.origin !== origin || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return fail(403);
  if (process.env.VERCEL_ENV !== "production") return fail(503);
  const today = dayNow();
  const auth = req.headers.authorization;
  if (auth && !authorized(auth, process.env.GHOSTED_DASHBOARD_KEY)) return fail(401);
  let pathname;
  if (!auth) {
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || "")) return fail(415);
    if (Number(req.headers["content-length"]) > 512) return fail(413);
    try { pathname = nameFor(req.body,today); } catch { return fail(400); }
    if (!pathname) return fail(400);
  }
  try {
    const { put, list, del } = await import("@vercel/blob");
    if (!auth) {
      // No request body, IP, full URL, names or exercise data in Blob.
      await put(pathname, "1", {access:"private", allowOverwrite:true, addRandomSuffix:false});
      return fail(204);
    }
    const paths = [], expired = [];
    let cursor;
    do {
      const page = await list({ prefix, cursor, limit:1000 });
      for (const b of page.blobs) {
        const day = Number(b.pathname.slice(prefix.length).split("/")[0]);
        if (day < today - 29) expired.push(b.url);
        else paths.push(b.pathname);
      }
      cursor = page.hasMore ? page.cursor : null;
    } while (cursor);
    // Only our own expired counts. Keep the dashboard usable if cleanup needs a retry.
    if (expired.length) await del(expired.slice(0,500)).catch(() => {});
    return res.status(200).json({days:aggregate(paths,today)});
  } catch { return fail(503); }
};
