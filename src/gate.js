import { WorkerEntrypoint } from "cloudflare:workers";

export class Page extends WorkerEntrypoint {
  async fetch() {
    return new Response(JSON.stringify({ run: crypto.randomUUID(), name: this.ctx.props.name ?? null }), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=60" },
    });
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    for (const k of [...url.searchParams.keys()]) if (k.startsWith("utm_")) url.searchParams.delete(k);
    const shared = url.pathname.startsWith("/list");
    const name = req.headers.get("cookie")?.match(/user=(\w+)/)?.[1];
    if (!shared && !name) return new Response("log in", { status: 401 });
    return ctx.exports.Page({ props: shared ? {} : { name } }).fetch(new Request(url, { method: "GET" }));
  },
};
