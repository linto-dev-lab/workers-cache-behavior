import { WorkerEntrypoint } from "cloudflare:workers";

// The pages of a made-up shop. Runs only when the cache has no copy.
export class Page extends WorkerEntrypoint {
  async fetch(req) {
    const url = new URL(req.url), run = crypto.randomUUID();
    if (req.method === "POST") return Response.json(await this.ctx.cache.purge({ tags: [url.searchParams.get("tag")] }));
    const [, kind, key] = url.pathname.split("/");
    if (kind === "item") {
      const price = Date.now() < Number(key.split("-")[0]) ? 1200 : 1500;
      return Response.json({ run, price }, {
        headers: {
          "cache-control": "no-cache", // browsers ask every time
          "cloudflare-cdn-cache-control": "public, max-age=3600",
          "cache-tag": `item-${key}`,
        },
      });
    }
    // "account" says nothing about caching on purpose.
    return Response.json({ run, name: req.headers.get("cookie")?.match(/user=(\w+)/)?.[1] ?? "visitor" });
  }
}

// The same pages, with a rule for pages that say nothing.
export class SafePage extends Page {
  async fetch(req) {
    const res = await super.fetch(req);
    if (!res.headers.has("cache-control")) res.headers.set("cache-control", "no-store");
    return res;
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "POST" && req.headers.get("x-lab-key") !== env.LAB_KEY) return new Response("no", { status: 403 });
    for (const k of [...url.searchParams.keys()]) if (k.startsWith("utm_")) url.searchParams.delete(k);
    const target = req.headers.get("x-unsafe") ? ctx.exports.Page : ctx.exports.SafePage;
    return target.fetch(new Request(url, req));
  },
};
