import { mkdir, writeFile } from "node:fs/promises";
const { SUB, LAB_KEY, OUT = "results/run-1" } = process.env;
const shop = `https://cache-lab-shop.${SUB}.workers.dev`, gate = `https://cache-lab-gate.${SUB}.workers.dev`, probe = `https://cache-lab-probe.${SUB}.workers.dev`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = () => crypto.randomUUID().slice(0, 8);
const range = (n) => [...Array(n).keys()];
async function get(url, headers = {}) {
  const sent = Date.now();
  const r = await fetch(url, { headers });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { text: text.slice(0, 80) }; }
  return { sent, got: Date.now(), http: r.status, cache: r.headers.get("cf-cache-status"), age: r.headers.get("age"), colo: r.headers.get("cf-ray")?.split("-")[1], ...body };
}
const cookie = (n) => (n ? { cookie: `user=${n}` } : {});
// Run jobs with a limit, so the load stays small.
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(range(n).map(async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
const parts = {
  async A() {
    const jobs = ["none", "private", "nostore", "nocache", "public60", "vary", "setcookie"].flatMap((v) => range(20).map(() => v));
    return pool(jobs, 14, async (variant) => {
      const url = `${shop}/account/${variant}/${id()}`;
      const first = await get(url, cookie("alice")); await sleep(1000);
      const again = await get(url, cookie("alice")), bob = await get(url, cookie("bob")), visitor = await get(url);
      return { variant, first, again, bob, visitor };
    });
  },
  async B() {
    const jobs = ["nocache", "max0", "private", "nostore", "public60"].flatMap((v) => range(20).map(() => v));
    return pool(jobs, 10, async (variant) => {
      const url = `${shop}/account/${variant}/${id()}?wait=1500`;
      const a = get(url, cookie("alice")); await sleep(300);
      const [alice, bob] = await Promise.all([a, get(url, cookie("bob"))]);
      return { variant, alice, bob };
    });
  },
  async C() {
    const jobs = ["none", "public60"].flatMap((v) => range(20).map(() => v));
    return pool(jobs, 8, async (variant) => {
      const url = `${shop}/account/${variant}/${id()}`;
      const first = await get(url, { authorization: "Bearer alice" }); await sleep(1000);
      return { variant, first, bob: await get(url, { authorization: "Bearer bob" }) };
    });
  },
  async D() {
    return pool(range(20), 5, async () => {
      const url = `${gate}/account/${id()}`; const seen = [];
      for (const n of range(5)) for (const name of ["alice", "bob"]) { seen.push({ asked: name, ...(await get(url, cookie(name))) }); if (n === 0) await sleep(500); }
      return { seen };
    });
  },
  async E() {
    const jobs = ["public60", "purge"].flatMap((v) => range(5).map(() => v));
    return pool(jobs, 10, async (mode) => {
      const change = Date.now() + 6000, key = `${change}-${id()}`, url = `${shop}/item/public60/${key}`;
      const polls = []; let purge = null; let purging = null;
      while (Date.now() < change + (mode === "purge" ? 15000 : 70000)) {
        polls.push(await get(url));
        if (mode === "purge" && !purging && Date.now() >= change)
          purging = (async () => { const sent = Date.now(); const r = await fetch(`${shop}/purge?tag=item-${key}`, { method: "POST", headers: { "x-lab-key": LAB_KEY } }); purge = { sent, done: Date.now(), http: r.status, body: await r.text() }; })();
        await sleep(mode === "purge" ? 150 : 500);
      }
      await purging;
      const after = polls.filter((p) => p.sent >= change);
      return { mode, purge, lastOld: Math.max(0, ...after.filter((p) => p.price === 1200).map((p) => (p.sent - change) / 1000)), firstNew: Math.min(...after.filter((p) => p.price === 1500).map((p) => (p.sent - change) / 1000)), runs: new Set(polls.map((p) => p.run)).size, requests: polls.length };
    });
  },
  async F() {
    const out = {};
    for (const [name, base] of [["shop", `${shop}/list/public60/${id()}`], ["gate", `${gate}/list/${id()}`]]) {
      const first = await get(`${base}?utm_source=x`); await sleep(1000);
      const seen = [first, ...(await pool(range(199), 10, (n) => get(`${base}?utm_source=s${n}`)))];
      out[name] = { requests: seen.length, runs: new Set(seen.map((s) => s.run)).size, errors: seen.filter((s) => s.http !== 200).length };
    }
    return out;
  },
  async H() {
    const jobs = ["none", "private"].flatMap((v) => range(10).map(() => v));
    return pool(jobs, 5, async (variant) => {
      const url = `${shop}/account/${variant}/${id()}`;
      const first = await get(url, cookie("alice")); await sleep(5000);
      const bob = await Promise.all(["enam", "wnam", "weur", "oc"].map(async (region) => {
        const r = await fetch(probe, { method: "POST", headers: { "x-lab-key": LAB_KEY }, body: JSON.stringify({ region, url, cookie: "user=bob" }) });
        const j = await r.json(); return { region, ...j, body: undefined, ...JSON.parse(j.body) };
      }));
      return { variant, first, bob };
    });
  },
  // Added after run 1: does the cache sit in front of the probes at all, and does a page opened there reach us here?
  async J() {
    const ask = async (region, url, name) => { const r = await fetch(probe, { method: "POST", headers: { "x-lab-key": LAB_KEY }, body: JSON.stringify({ region, url, cookie: `user=${name}` }) }); const j = await r.json(); return { ...j, body: undefined, ...JSON.parse(j.body) }; };
    const jobs = ["enam", "wnam", "weur", "oc"].flatMap((r) => range(5).map(() => r));
    return pool(jobs, 5, async (region) => {
      const url = `${shop}/account/none/${id()}`;
      const carol = await ask(region, url, "carol"); await sleep(1000);
      const dave = await ask(region, url, "dave"); await sleep(5000);
      return { region, carol, dave, here: await get(url, cookie("bob")) };
    });
  },
  async I() {
    return pool(range(10), 10, async () => {
      const publish = Date.now() + 4000, url = `${shop}/new/none/${publish}-${id()}`;
      const before = await get(url); await sleep(publish - Date.now() + 1000);
      return { before, after: await get(url) };
    });
  },
};
await mkdir(OUT, { recursive: true });
await Promise.all(process.argv.slice(2).map(async (p) => {
  try { await writeFile(`${OUT}/${p}.json`, JSON.stringify({ at: new Date().toISOString(), rows: await parts[p]() }, null, 1)); console.log(p, "done"); }
  catch (e) { console.log(p, "FAILED", e); await writeFile(`${OUT}/${p}.failed.txt`, String(e.stack).replaceAll(SUB, "<sub>")); }
}));
