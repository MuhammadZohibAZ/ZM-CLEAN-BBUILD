// Serves public/_figma/*.json with CORS on http://localhost:8446 so the Figma "Rep builder" plugin can read them.
// Usage: node scripts/figma-serve.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const DIR = new URL("../public/_figma/", import.meta.url);
createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const name = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "");
  if (!/^((p[2-9]|cust)\/)?[\w.-]+\.json$/.test(name)) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(new URL(name, DIR));
    res.writeHead(200, { "Content-Type": "application/json" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(8446, () => console.log("Rep builder files on http://localhost:8446"));
