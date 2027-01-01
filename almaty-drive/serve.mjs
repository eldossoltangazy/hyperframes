import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize, extname } from "node:path";
const T = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".jpg": "image/jpeg",
};
http
  .createServer(async (q, r) => {
    const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(
      /^(\.\.[/\\])+/,
      "",
    );
    try {
      const b = await readFile(join("dist", p === "/" ? "index.html" : p));
      r.writeHead(200, {
        "content-type": T[extname(p)] || (p === "/" ? "text/html" : "application/octet-stream"),
      });
      r.end(b);
    } catch {
      r.writeHead(404);
      r.end();
    }
  })
  .listen(process.env.PORT || 5180, "127.0.0.1", () =>
    console.log("http://127.0.0.1:" + (process.env.PORT || 5180)),
  );
