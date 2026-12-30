import { readFile, readdir } from "node:fs/promises";
const dir = process.argv[2] ?? "results/run-1", out = {};
const load = async (p) => { try { return JSON.parse(await readFile(`${dir}/${p}.json`)).rows; } catch { return null; } };
const by = (rows, f) => Object.groupBy(rows, f);
const tally = (list) => { const t = {}; for (const x of list) t[x] = (t[x] ?? 0) + 1; return t; };
const A = await load("A"), B = await load("B"), C = await load("C"), D = await load("D"), E = await load("E"), F = await load("F"), H = await load("H"), I = await load("I"), G = await load("G");
for (const [k, R] of [["A", A], ["C", C]]) if (R) out[k] = Object.fromEntries(Object.entries(by(R, (r) => r.variant)).map(([v, r]) => [v, {
  pages: r.length, bobGotAlice: r.filter((x) => x.bob.name === "alice").length, bobStatus: tally(r.map((x) => x.bob.cache)),
  ...(r[0].visitor && { visitorGotAlice: r.filter((x) => x.visitor.name === "alice").length, aliceAgainSameRun: r.filter((x) => x.again.run === x.first.run).length }),
  not200: r.flatMap((x) => [x.first, x.again, x.bob, x.visitor]).filter((x) => x && x.http !== 200).length }]));
if (B) out.B = Object.fromEntries(Object.entries(by(B, (r) => r.variant)).map(([v, r]) => [v, { pages: r.length, bobGotAlice: r.filter((x) => x.bob.name === "alice").length, bobStatus: tally(r.map((x) => x.bob.cache)), gapMs: [Math.min(...r.map((x) => x.bob.sent - x.alice.sent)), Math.max(...r.map((x) => x.bob.sent - x.alice.sent))], not200: r.flatMap((x) => [x.alice, x.bob]).filter((x) => x.http !== 200).length }]));
if (D) out.D = { pages: D.length, requests: D.flatMap((d) => d.seen).length, wrongName: D.flatMap((d) => d.seen).filter((s) => s.name !== s.asked).length, innerRunsPerPage: tally(D.map((d) => new Set(d.seen.map((s) => s.run)).size)) };
if (E) out.E = Object.fromEntries(Object.entries(by(E, (r) => r.mode)).map(([m, r]) => [m, r.map((x) => ({ lastOld: x.lastOld, firstNew: x.firstNew, purgeMs: x.purge && x.purge.done - x.purge.sent, purge: x.purge?.body, runs: x.runs, requests: x.requests }))]));
if (F) out.F = F;
if (H) out.H = Object.fromEntries(Object.entries(by(H, (r) => r.variant)).map(([v, r]) => [v, Object.fromEntries(Object.entries(by(r.flatMap((x) => x.bob), (b) => b.region)).map(([g, b]) => [g, { colo: tally(b.map((x) => x.colo)), bobGotAlice: b.filter((x) => x.name === "alice").length, of: b.length, status: tally(b.map((x) => x.status)) }]))]));
if (I) out.I = { pages: I.length, still404: I.filter((x) => x.after.http === 404).length, before: tally(I.map((x) => x.before.http)), status: tally(I.map((x) => x.after.cache)) };
if (G) out.G = G;
console.log(JSON.stringify(out, null, 1));
