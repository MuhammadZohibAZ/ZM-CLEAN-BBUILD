// Minimal client for the "Claude Talk to Figma" relay (ws://localhost:3055).
// Joins a plugin channel and sends commands the same way the MCP server does.
// Usage as a library:  const fig = await connect("iryxzis7"); await fig.run("get_pages");
// Usage from the shell: bun scripts/figma-relay.mjs <channel> <command> '<json params>'

const URL = process.env.FIGMA_RELAY ?? "ws://localhost:3055";

export async function connect(channel) {
  const ws = new WebSocket(URL);
  const pending = new Map();
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error(`Cannot reach the relay at ${URL}`));
  });
  ws.onmessage = (ev) => {
    let json;
    try {
      json = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (json.type === "queue_position" || json.type === "progress_update") return;
    const msg = json.message;
    if (!msg || msg.command || !msg.id || !pending.has(msg.id)) return;
    const { resolve, reject, timer } = pending.get(msg.id);
    clearTimeout(timer);
    pending.delete(msg.id);
    const err = msg.error ?? msg.result?.error;
    err ? reject(new Error(typeof err === "string" ? err : JSON.stringify(err))) : resolve(msg.result);
  };

  const send = (command, params = {}, timeoutMs = 120000) =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${command} timed out`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      const request =
        command === "join"
          ? { id, type: "join", channel, sessionId: "rep-journey", message: { id, command, params: { ...params, commandId: id } } }
          : { id, type: "message", channel, message: { id, command, params: { ...params, commandId: id } } };
      ws.send(JSON.stringify(request));
    });

  await send("join", { channel }, 15000).catch(() => {}); // the relay may not echo a join reply
  return { run: send, close: () => ws.close() };
}

if (import.meta.main) {
  const [channel, command, params] = process.argv.slice(2);
  const fig = await connect(channel);
  try {
    console.log(JSON.stringify(await fig.run(command, params ? JSON.parse(params) : {}), null, 1));
  } finally {
    fig.close();
  }
}
