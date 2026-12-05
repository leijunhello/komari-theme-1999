import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { live, result } from "./demo-data.mjs";

const port = Number(process.argv[2] || 5206);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("请输入有效的本地端口。");
const host = "127.0.0.1:" + port;
const origin = "http://" + host;
const dist = resolve(dirname(fileURLToPath(import.meta.url)), "dist");
const prefix = "/themes/Komari1999/dist/";
const methods = new Set(["public:getPublicSettings", "public:getNodesInformation", "public:getRecordsByUUID", "public:getPingRecords"]);
const mime = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2",
};
const json = (res, value) => res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(value));
const text = (res, status, value) => res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }).end(value);

createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
  if (req.headers.host !== host) return res.writeHead(403).end();
  try {
    const route = new URL(req.url, origin).pathname;
    if (route === "/api/rpc2" && req.method === "POST") {
      if (req.headers.origin !== origin) return res.writeHead(403).end();
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 8192) return res.writeHead(413).end();
      }
      let request;
      try { request = JSON.parse(raw); }
      catch { return text(res, 400, "无效的 JSON 请求"); }
      if (!methods.has(request?.method)) return res.writeHead(403).end();
      return json(res, { jsonrpc: "2.0", id: request.id, result: result(request.method, request.params) });
    }

    if (req.method !== "GET") return res.writeHead(405).end();
    if (route === "/__preview/live") return json(res, live());
    if (route === "/admin") return text(res, 200, "这是使用模拟数据的本地演示。实际登录入口由安装了主题的 Komari 实例提供。");
    const file = route === "/" ? "index.html" : route.startsWith(prefix) ? decodeURIComponent(route.slice(prefix.length)) : null;
    if (!file) return res.writeHead(404).end();
    const full = resolve(dist, file);
    const contentType = mime[extname(full)];
    if (!full.startsWith(dist + sep) || !contentType) return res.writeHead(404).end();
    const raw = await readFile(full);
    const content = file === "index.html"
      ? raw.toString("utf8").replace("</head>", '<meta name="komari-preview"></head>') : raw;
    return res.writeHead(200, { "Content-Type": contentType }).end(content);
  } catch (error) {
    if (error.code === "ENOENT") return text(res, 404, "请先运行 npm run build。");
    return text(res, 500, "本地预览请求失败。");
  }
}).listen(port, "127.0.0.1", () => console.log("Komari 1999 模拟预览 " + origin + "/"));
