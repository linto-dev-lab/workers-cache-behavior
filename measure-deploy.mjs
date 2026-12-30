// Part G: node measure-deploy.mjs <default|cross>. Deploys a separate copy of `shop` twice.
import { execFile } from "node:child_process"; import { promisify } from "node:util"; import { writeFile } from "node:fs/promises";
const run = promisify(execFile), mode = process.argv[2], { SUB, PROFILE } = process.env;
const name = `cache-lab-deploy-${mode}`, base = `https://${name}.${SUB}.workers.dev`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const config = mode === "cross" ? "wrangler.shop-cross.jsonc" : "wrangler.shop.jsonc";
const deploy = (b) => run("wrangler", ["deploy", ...(PROFILE ? ["--profile", PROFILE] : []), "-c", config, "--name", name, "--var", `BUILD:${b}`]);
const settle = async (b) => { let ok = 0; for (let i = 0; i < 120 && ok < 10; i++) { const t = await fetch(`${base}/build`).then((r) => r.text()).catch(() => ""); ok = t === b ? ok + 1 : 0; await sleep(400); } if (ok < 10) throw new Error(`build ${b} not live`); };
const get = async (u) => { const r = await fetch(u, { headers: { cookie: "user=alice" } }); return { http: r.status, cache: r.headers.get("cf-cache-status"), age: r.headers.get("age"), ...(await r.json()) }; };
const WAIT = Number(process.env.WAIT ?? 0), OUT = process.env.OUT ?? "results/run-1";
await deploy("1"); await settle("1"); await sleep(WAIT);
const pages = Array.from({ length: 10 }, () => `${base}/account/none/${crypto.randomUUID().slice(0, 8)}`), rows = [];
for (const u of pages) rows.push({ first: await get(u) });
await sleep(1000);
for (const [i, u] of pages.entries()) rows[i].again = await get(u);
await deploy("2"); await settle("2"); await sleep(WAIT);
for (const [i, u] of pages.entries()) rows[i].afterDeploy = await get(u);
await writeFile(`${OUT}/G-${mode}.json`, JSON.stringify({ at: new Date().toISOString(), rows }, null, 1));
const n = (f) => rows.filter(f).length;
console.log(mode, { pages: rows.length, hitBefore: n((r) => r.again.run === r.first.run), hitAfterDeploy: n((r) => r.afterDeploy.run === r.first.run), status: rows.map((r) => r.afterDeploy.cache).join(",") });
