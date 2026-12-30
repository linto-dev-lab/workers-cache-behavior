// Part K: the rules together. 20 pages each.
import { writeFile } from "node:fs/promises";
const { SUB, LAB_KEY } = process.env, base = `https://cache-lab-final.${SUB}.workers.dev`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = () => crypto.randomUUID().slice(0, 8);
const get = async (u, h = {}) => { const r = await fetch(u, { headers: h }); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = { text: t.slice(0, 60) }; } return { http: r.status, status: r.headers.get("cf-cache-status"), cc: r.headers.get("cache-control"), cdn: r.headers.get("cloudflare-cdn-cache-control"), tag: r.headers.get("cache-tag"), ...b }; };
const n = Array.from({ length: 20 }), out = {};
const account = async (h) => Promise.all(n.map(async () => { const u = `${base}/account/${id()}`; const a = await get(u, { cookie: "user=alice", ...h }); await sleep(1000); return { a, b: await get(u, { cookie: "user=bob", ...h }) }; }));
const item = () => Promise.all(n.slice(0, 5).map(async () => {
  const change = Date.now() + 6000, key = `${change}-${id()}`, u = `${base}/item/${key}`;
  const first = await get(`${u}?utm_source=mail`); await sleep(1500); const second = await get(`${u}?utm_source=ad`);
  await sleep(change - Date.now() + 1000); const beforePurge = await get(u);
  const p = await fetch(`${base}/purge?tag=item-${key}`, { method: "POST", headers: { "x-lab-key": LAB_KEY } }); const purge = await p.text();
  await sleep(1000); return { first, second, beforePurge, purge, afterPurge: await get(u) };
}));
[out.unsafe, out.safe, out.item] = await Promise.all([account({ "x-unsafe": "1" }), account({}), item()]);
await writeFile("results/run-3/K.json", JSON.stringify({ at: new Date().toISOString(), ...out }, null, 1));
for (const k of ["unsafe", "safe"]) console.log(k, "bob got alice:", out[k].filter((x) => x.b.name === "alice").length, "/", out[k].length, [...new Set(out[k].map((x) => x.b.status))]);
for (const r of out.item) console.log(r.first.price, r.first.status, "| other utm:", r.second.price, r.second.status, "| after change:", r.beforePurge.price, r.beforePurge.status, "| after purge:", r.afterPurge.price, r.afterPurge.status, r.purge, "| browser sees:", r.second.cc, r.second.cdn, r.second.tag);
