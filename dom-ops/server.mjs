// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const MIME_TYPES = Object.freeze({
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
});

// COOP + COEP enable crossOriginIsolated so Chromium exposes high-resolution
// performance.now() (~5µs) and performance.measureUserAgentSpecificMemory().
export const SECURITY_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
});

export async function startDomOpsServer(distRoot) {
  const root = resolve(distRoot);

  const server = createServer(async (req, res) => {
    try {
      const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      let pathname = decodeURIComponent(requestUrl.pathname);
      if (pathname.endsWith("/")) {
        pathname += "index.html";
      }
      const relativePath = pathname.replace(/^\/+/u, "");
      const targetPath = resolve(root, relativePath);
      if (!targetPath.startsWith(root + sep) && targetPath !== root) {
        res.writeHead(403, SECURITY_HEADERS);
        res.end("Forbidden");
        return;
      }
      const body = await readFile(targetPath);
      const mime = MIME_TYPES[extname(targetPath)] ?? "application/octet-stream";
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        "Content-Type": mime,
      });
      res.end(body);
    } catch (error) {
      if (error && typeof error === "object" && error.code === "ENOENT") {
        res.writeHead(404, SECURITY_HEADERS);
        res.end("Not Found");
        return;
      }
      res.writeHead(500, SECURITY_HEADERS);
      res.end(error instanceof Error ? error.message : String(error));
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });

  const address = server.address();
  const url = `http://127.0.0.1:${address.port}`;

  return Object.freeze({
    url,
    async stop() {
      await new Promise((resolveClose) => server.close(resolveClose));
    },
  });
}
