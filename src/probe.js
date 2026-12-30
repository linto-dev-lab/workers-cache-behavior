import { DurableObject } from "cloudflare:workers";
export class Probe extends DurableObject {
  async get(url, cookie) {
    const r = await fetch(url, { headers: { cookie } });
    const body = await r.text();
    return { http: r.status, colo: r.headers.get("cf-ray")?.split("-")[1], status: r.headers.get("cf-cache-status"), age: r.headers.get("age"), body };
  }
}
export default {
  async fetch(req, env) {
    if (req.headers.get("x-lab-key") !== env.LAB_KEY) return new Response("no", { status: 403 });
    const { region, url, cookie } = await req.json();
    const id = env.PROBE.idFromName(`probe-${region}`);
    return Response.json(await env.PROBE.get(id, { locationHint: region }).get(url, cookie));
  },
};
