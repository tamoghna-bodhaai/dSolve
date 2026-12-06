/**
 * Lets a phone on the same Wi-Fi be the camera for a live session in
 * development. Phones allow the camera only over HTTPS, and `next dev` is
 * plain HTTP on localhost, so this forwards just what the camera page needs.
 *
 *   npm run dev:phone      (alongside `npm run dev`)
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { type IncomingMessage, request } from "node:http";
import { createServer } from "node:https";

const APP = { host: "localhost", port: Number(process.env.PORT ?? 3000) };
const PORT = 3443;
const DIR = ".data/https";
const ALLOWED = /^\/(cam$|cam\?|_next\/|__next|api\/live\/phone$|favicon\.ico)/;

if (!existsSync(`${DIR}/cert.pem`)) {
  mkdirSync(DIR, { recursive: true });
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365", "-subj", "/CN=dSolve dev",
    "-keyout", `${DIR}/key.pem`, "-out", `${DIR}/cert.pem`,
  ], { stdio: "ignore" });
}

const forward = (req: IncomingMessage) => {
  const origin = `http://${APP.host}:${APP.port}`;
  const headers = { ...req.headers, host: `${APP.host}:${APP.port}` };
  if (headers.origin) headers.origin = origin;
  if (headers.referer) headers.referer = `${origin}/cam`;
  return request({ ...APP, method: req.method, path: req.url, headers });
};

const server = createServer({ key: readFileSync(`${DIR}/key.pem`), cert: readFileSync(`${DIR}/cert.pem`) }, (req, res) => {
  if (!ALLOWED.test(req.url ?? "")) return void res.writeHead(404).end();
  const up = forward(req);
  up.on("response", (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end("Start the app first: npm run dev")));
  req.pipe(up);
});

// Next's dev client keeps a websocket open.
server.on("upgrade", (req, socket, head) => {
  if (!ALLOWED.test(req.url ?? "")) return void socket.destroy();
  const up = forward(req);
  up.on("upgrade", (r, upstream, rest) => {
    const lines = Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join("\r\n")}\r\n\r\n`);
    if (rest.length) socket.write(rest);
    if (head.length) upstream.write(head);
    upstream.pipe(socket).pipe(upstream);
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
  });
  up.on("response", () => socket.destroy());
  up.on("error", () => socket.destroy());
  up.end();
});

server.listen(PORT, () => console.log(`Phone camera link ready on port ${PORT}. The QR code in dSolve Live points here.`));
