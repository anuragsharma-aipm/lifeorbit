import { createServer, type Server } from "node:http";

/** Stands in for the outside world: two AI providers and a news feed. It records what LifeOrbit sends. */
export class Outside {
  sent: { path: string; key: string; body: string }[] = [];
  private server: Server;
  constructor(private host = process.env.E2E_OUTSIDE_HOST ?? "127.0.0.1", private port = Number(process.env.E2E_OUTSIDE_PORT ?? 4010)) {
    this.server = createServer((req, res) => {
      const say = (body: string, type = "application/json") => { res.writeHead(200, { "Content-Type": type }); res.end(body); };
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        const path = req.url ?? "";
        if (path === "/feed.xml") return say(`<?xml version="1.0"?><rss version="2.0"><channel><title>Orbit Times</title><item><title>A calmer way to plan a week</title><link>https://news.example.org/calmer-week</link><description>Researchers looked at small plans.</description><pubDate>${new Date(Date.now() - 3600e3).toUTCString()}</pubDate><guid>1</guid></item></channel></rss>`, "application/rss+xml");
        this.sent.push({ path, key: String(req.headers.authorization ?? ""), body });
        if (path.endsWith("/models")) return say(JSON.stringify({ data: [{ id: "model-of-" + path.split("/")[1] }] }));
        const name = path.split("/")[1];
        say(JSON.stringify({ model: `model-of-${name}`, choices: [{ message: { content: `Provider ${name} says: choose one small thing today.` }, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 20 } }));
      });
    });
  }
  url(path: string) { return `http://${this.host}:${this.port}${path}`; }
  start() { return new Promise<void>((done) => this.server.listen(this.port, "0.0.0.0", done)); }
  stop() { return new Promise((done) => this.server.close(done)); }
}
