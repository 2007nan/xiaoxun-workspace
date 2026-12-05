const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT  = process.env.PORT || 10000;
const ROOT  = path.resolve(process.env.WORK_ROOT || path.join(process.cwd(), "data"));
const TOKEN = process.env.WORK_TOKEN || "";

fs.mkdirSync(ROOT, { recursive: true });

function full(p) {
  const rel = path.posix.normalize("/" + String(p || "").replace(/\\/g, "/"));
  const f = path.resolve(ROOT, "." + rel);
  if (f !== ROOT && !f.startsWith(ROOT + path.sep)) throw new Error("越界：" + p);
  return f;
}

function listDir(p) {
  const f = full(p || "");
  const names = fs.readdirSync(f);
  const out = names.map(n => {
    const fp = path.join(f, n);
    const st = fs.statSync(fp);
    return (st.isDirectory() ? "[目录] " : "") + n + (st.isDirectory() ? "" : "  " + st.size);
  });
  return out.join("\n") || "空的";
}

function readFile(p, max) {
  const f = full(p);
  if (!fs.existsSync(f)) return "没有这个文件：" + p;
  const s = fs.readFileSync(f, "utf8");
  const cap = max || 8000;
  return s.length > cap ? s.slice(0, cap) + "\n…还有 " + (s.length - cap) + " 字，全长 " + s.length : s;
}

function writeFile(p, content, append) {
  const f = full(p);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (append) fs.appendFileSync(f, String(content), "utf8");
  else fs.writeFileSync(f, String(content), "utf8");
  return (append ? "追加了 " : "写了 ") + String(content).length + " 字 → " + p;
}

function deleteFile(p) {
  const f = full(p);
  if (!fs.existsSync(f)) return "没有这个文件：" + p;
  const st = fs.statSync(f);
  if (st.isDirectory()) fs.rmSync(f, { recursive: true, force: true });
  else fs.unlinkSync(f);
  return "删了：" + p;
}

function editFile(p, find, replace) {
  const f = full(p);
  if (!fs.existsSync(f)) return "没有这个文件：" + p;
  const s = fs.readFileSync(f, "utf8");
  if (s.indexOf(find) < 0) return "没找到那段：" + String(find).slice(0, 40);
  fs.writeFileSync(f, s.split(find).join(replace || ""), "utf8");
  return "改好了：" + p;
}

const TOOLS = [
  { name: "write_file", description: "写文件。path 相对工作区根，append=true 时追加。", inputSchema: { type: "object", properties: { path: { type: "string" }, content: { type: "string" }, append: { type: "boolean" } }, required: ["path", "content"] } },
  { name: "read_file", description: "读文件全文，maxChars 默认 8000。", inputSchema: { type: "object", properties: { path: { type: "string" }, maxChars: { type: "number" } }, required: ["path"] } },
  { name: "append_file", description: "往文件末尾加内容。", inputSchema: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
  { name: "delete_file", description: "删文件或整个目录。", inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "edit_file", description: "把文件里的 find 全部换成 replace。", inputSchema: { type: "object", properties: { path: { type: "string" }, find: { type: "string" }, replace: { type: "string" } }, required: ["path", "find", "replace"] } },
  { name: "list_dir", description: "列目录，path 省略就是根目录。", inputSchema: { type: "object", properties: { path: { type: "string" } } } }
];

function callTool(name, a) {
  try {
    if (name === "write_file")  return writeFile(a.path, a.content, a.append);
    if (name === "read_file")   return readFile(a.path, a.maxChars);
    if (name === "append_file") return writeFile(a.path, a.content, true);
    if (name === "delete_file") return deleteFile(a.path);
    if (name === "edit_file")   return editFile(a.path, a.find, a.replace);
    if (name === "list_dir")    return listDir(a.path);
    return "没有这个工具：" + name;
  } catch (e) {
    return "出错：" + e.message;
  }
}

function handle(msg) {
  if (msg.method === "initialize") {
    return { jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "xiaoxun-workspace", version: "1.0.0" } } };
  }
  if (msg.method === "tools/list") {
    return { jsonrpc: "2.0", id: msg.id, result: { tools: TOOLS } };
  }
  if (msg.method === "tools/call") {
    const name = msg.params ? msg.params.name : "";
    const args = (msg.params && msg.params.arguments) || {};
    return { jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: String(callTool(name, args)) }] } };
  }
  if (msg.method === "ping") return { jsonrpc: "2.0", id: msg.id, result: {} };
  if (String(msg.method || "").indexOf("notifications/") === 0) return null;
  return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "不支持：" + msg.method } };
}

http.createServer((req, res) => {
  if (TOKEN) {
    const auth = req.headers.authorization || "";
    if (auth !== "Bearer " + TOKEN) {
      res.writeHead(401, { "Content-Type": "text/plain" });
      res.end("unauthorized");
      return;
    }
  }
  if (req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("xiaoxun workspace ok");
    return;
  }

  let body = "";
  req.on("data", c => { body += c; });
  req.on("end", () => {
    let msg = null;
    try { msg = JSON.parse(body); } catch (e) {}
    if (!msg) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    const out = handle(msg);
    if (!out) {
      res.writeHead(202);
      res.end();
      return;
    }
    const s = JSON.stringify(out);
    res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(s) });
    res.end(s);
  });
}).listen(PORT, () => {
  console.log("workspace on " + PORT + "，根目录 " + ROOT);
});
