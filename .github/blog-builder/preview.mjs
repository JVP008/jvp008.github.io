import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const POSTS_DIR = path.join(ROOT_DIR, "blog", "posts");
const NODE_MODULES_DIR = path.join(__dirname, "node_modules");

if (!fs.existsSync(NODE_MODULES_DIR)) {
  console.log("Installing blog builder dependencies (first run only)...");
  execSync("npm ci", { cwd: __dirname, stdio: "inherit" });
}

const { buildBlog } = await import("./build.mjs");

function safeBuild() {
  try {
    const { posts, removed } = buildBlog();
    const removedMsg =
      removed.length > 0 ? ` | removed: ${removed.join(", ")}` : "";
    console.log(`[build] ${posts.length} post(s) ready${removedMsg}`);
  } catch (err) {
    console.error("[build] Error:", err.message);
  }
}

safeBuild();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const PORT = Number(process.env.PORT) || 4000;

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const relativePath = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  let filePath = path.resolve(ROOT_DIR, relativePath);

  if (!filePath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, "127.0.0.1", () => {
  const previewUrl = `http://127.0.0.1:${PORT}/blog/index.html`;
  console.log(`Preview running at ${previewUrl}`);
  console.log("Watching blog/posts/ for changes... Press Ctrl+C to stop.");

  if (!process.env.NO_OPEN && process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", previewUrl], { detached: true, stdio: "ignore" }).unref();
  }
});

let timer = null;
if (fs.existsSync(POSTS_DIR)) {
  fs.watch(POSTS_DIR, () => {
    clearTimeout(timer);
    timer = setTimeout(safeBuild, 150);
  });
}
