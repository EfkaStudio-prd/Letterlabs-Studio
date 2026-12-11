import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findHandoffFile } from "./handoff.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "dist");
const port = Number(process.env.PORT || 4173);

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff2": "font/woff2",
  ".dxf": "application/dxf",
  ".gcode": "text/plain; charset=utf-8",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
};

if (!fs.existsSync(root)) {
  console.error("dist/ belum ada. Jalankan `npm run build` dulu.");
  process.exit(1);
}

function sendFile(res, file, cache = "no-store") {
  res.setHeader("Content-Type", mime[path.extname(file).toLowerCase()] || "application/octet-stream");
  res.setHeader("Cache-Control", cache);
  fs.createReadStream(file).pipe(res);
}

http
  .createServer((req, res) => {
    const url = new URL(req.url || "/", "http://localhost");

    if (url.pathname === "/handoff/job.dxf") {
      const file = findHandoffFile();
      if (!file) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Handoff belum ada. Kirim seleksi dari CorelDRAW lewat LetterLabs Send.");
        return;
      }
      sendFile(res, file);
      return;
    }

    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const file = path.normalize(path.join(root, pathname));
    if (!file.startsWith(root)) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      sendFile(res, file, pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-store");
      return;
    }
    sendFile(res, path.join(root, "index.html"));
  })
  .listen(port, "0.0.0.0", () => {
    console.log(`LetterLabs Studio production: http://localhost:${port}/`);
    console.log(`Handoff aktif: ${findHandoffFile() || "(belum ada job.dxf)"}`);
  });
