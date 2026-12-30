const CC = {
  none: undefined, setcookie: undefined, private: "private", nostore: "no-store", nocache: "no-cache",
  max0: "max-age=0", public60: "public, max-age=60", vary: "public, max-age=60",
};
const who = (req) =>
  req.headers.get("authorization")?.replace("Bearer ", "") ??
  req.headers.get("cookie")?.match(/user=(\w+)/)?.[1] ?? "visitor";

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const [, kind, variant, key] = url.pathname.split("/");
    const headers = { "content-type": "application/json" };
    if (CC[variant]) headers["cache-control"] = CC[variant];
    if (variant === "vary") headers.vary = "Cookie";
    if (variant === "setcookie") headers["set-cookie"] = "seen=1; Path=/";
    const run = crypto.randomUUID();
    const reply = (body, status = 200) => new Response(JSON.stringify({ run, ...body }), { status, headers });

    if (kind === "purge" && req.method === "POST") {
      if (req.headers.get("x-lab-key") !== env.LAB_KEY) return new Response("no", { status: 403 });
      return Response.json(await ctx.cache.purge({ tags: [url.searchParams.get("tag")] }));
    }
    if (kind === "account") {
      const wait = Math.min(Number(url.searchParams.get("wait") ?? 0), 3000);
      if (wait) await new Promise((r) => setTimeout(r, wait));
      return reply({ name: who(req) });
    }
    // The change moment is written in the path, so no storage is needed.
    if (kind === "item") {
      headers["cache-tag"] = `item-${key}`;
      return reply({ price: Date.now() < Number(key.split("-")[0]) ? 1200 : 1500 });
    }
    if (kind === "new") {
      return Date.now() < Number(key.split("-")[0]) ? reply({ page: "not found" }, 404) : reply({ page: "published" });
    }
    // Used by part G only, to know which deployment answers.
    if (kind === "build") return new Response(env.BUILD ?? "0", { headers: { "cache-control": "no-store" } });
    if (kind === "list") return reply({ page: "list" });
    return new Response("no page", { status: 404, headers: { "cache-control": "no-store" } });
  },
};
