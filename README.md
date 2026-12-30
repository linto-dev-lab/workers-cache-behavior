# Workers Cache behavior

What does [Workers Cache](https://developers.cloudflare.com/workers/cache/) store when a Worker says nothing about caching, and who receives the stored response?

Workers Cache is turned on with one setting. The documentation says that a `200` response without `Cache-Control` is stored for two hours, and that request headers such as `Cookie` are not part of the cache key. This repository checks what that means for pages that differ per person, and compares ways to write the rule per page.

## Setup

- `shop`: one Worker with `cache.enabled: true`. Every response carries the name taken from the cookie and a random id made when the Worker runs, so a repeated id means the Worker did not run.
- `gate`: a gateway entrypoint with caching off, which reads the name, removes tracking parameters and calls an inner entrypoint with caching on. The name is passed in `ctx.props`, which is part of the cache key.
- `probe`: Durable Objects with location hints that request `shop` from other regions.
- `measure.mjs` sends the requests from one computer. All names, prices and pages are made up.

## Questions and criteria (written before the run)

| Part | What is sent | Trials | What is counted |
| --- | --- | --- | --- |
| A. Next person | A page is opened by alice, then alice, bob and a visitor without a cookie, one second later. Header variants: none, `private`, `no-store`, `no-cache`, `public, max-age=60`, `public, max-age=60` with `Vary: Cookie`, none with `Set-Cookie` | 20 pages each | bob's responses that carry alice's name |
| B. Same moment | The page takes 1.5 seconds to build. bob asks 0.3 seconds after alice | 20 pages each for `no-cache`, `max-age=0`, `private`, `no-store`, `public, max-age=60` | bob's responses that carry alice's name |
| C. Authorization header | Same as A with `Authorization` instead of a cookie. Variants: none, `public, max-age=60` | 20 pages each | bob's responses that carry alice's name |
| D. Gateway | alice and bob open the same page five times each, in turns, through `gate` | 20 pages | Wrong names, and runs of the inner entrypoint |
| E. Price change | The price changes at a known moment. `max-age=60` alone, and `max-age=60` with a purge by tag right after the change | 5 pages each | Seconds from the change to the last old price and the first new price |
| F. Tracking parameters | 200 requests for one page, each with a different `utm_source`, to `shop` and to `gate` | 1 each | Runs of the Worker that builds the page |
| G. Deployment | A stored page is requested after a new deployment, with the default and with `cross_version_cache: true` | 10 pages each | Pages still served from the cache |
| H. Other regions | alice opens a page here. bob opens it from four other regions 5 seconds later. Variants: none, `private` | 10 pages each | bob's responses that carry alice's name |
| I. Not found | A page is requested before it exists (404, no header) and again right after it is published | 10 pages | Requests that still get 404 |

1. "Another person's page is served" is claimed for a variant only if it happens in at least 18 of 20 pages (A, C) or 9 of 10 (H, per region). "Is not served" is claimed only for 0. Anything between is reported as it is.
2. Part B is claimed as "can happen" if it happens in at least 5 of 20 pages. `public, max-age=60` is the positive control and `private` the negative control. If a control fails, part B is discarded.
3. D is called separated only with 0 wrong names in all requests.
4. E is reported as a range over the 5 pages. No average is quoted alone.
5. H counts a region only by the location reported in the response, not by the hint.
6. No speed is measured or claimed.
7. If a part stops halfway or a request fails, the part is repeated from new pages and the failed run is kept in the results.

## Run 2 (added after run 1, before run 2)

Run 1 left two gaps.

- G: only 4 of 10 (default) and 7 of 10 (cross) pages were served from the cache even before the second deployment, one second after they were first opened. So the comparison in run 1 has no valid control. Run 2 waits 30 seconds after each deployment. It counts only if at least 9 of 10 pages hit before the second deployment.
- H: no region received alice's page, although the documentation describes an upper tier shared by all data centers. Run 1 did not show that the cache works for the probes. Part J opens a page twice from the same region (carol, then dave), then once from here (bob), 5 pages for each of four regions.

## Results (2026-12-30, Japan time)

Raw output: [`results/run-1`](results/run-1), [`results/run-2`](results/run-2). Apart from the probes, every recorded location was NRT.

| Part | Result |
| --- | --- |
| A. Next person | bob got alice's page in 20 of 20 pages with no header, and in 20 of 20 with `public, max-age=60`. 0 of 20 with `private`, `no-store`, `no-cache`, `Vary: Cookie` and `Set-Cookie`. The visitor without a cookie got the same results as bob |
| B. Same moment | 20 of 20 with `public, max-age=60` (positive control). 0 of 20 with `no-cache`, `max-age=0`, `private` and `no-store` |
| C. Authorization header | 0 of 20 with no header. 20 of 20 with `public, max-age=60` |
| D. Gateway with `ctx.props` | 0 wrong names in 200 requests. The inner entrypoint ran twice per page, once per person |
| E. Price change | `max-age=60` alone: the old price was still sent 53.8 to 54.1 seconds after the change (the page had been stored about 6 seconds before it). With a purge by tag: last old price 0.09 to 0.23 seconds after the change, first new price 0.26 to 0.41 seconds |
| F. Tracking parameters | 200 requests: 200 runs without the gateway, 1 run with it |
| G. Deployment (run 2) | Default: 10 of 10 pages hit before the deployment, 0 of 10 after it. `cross_version_cache`: 10 of 10 before, 10 of 10 after |
| H. Other regions | 0 of 10 in each of ATL, DFW, AMS and MEL, with no header and with `private` |
| I. Not found | 10 of 10 pages still returned 404 one second after they were published |
| J. Same region (run 2) | dave got carol's page in 20 of 20 pages. The same page requested from here afterwards was not in the cache in 20 of 20 |

- Run 1 of part G is not used: the control failed. Right after the first deployment some responses were `BYPASS`, so pages were not stored yet. The documentation [describes this](https://developers.cloudflare.com/workers/cache/debugging/): until a deployment reaches every location, some responses are returned but not stored. One attempt before it stopped with an error, see `results/run-1/G.failed-1.txt`.
- The documentation says that a later request from any data center can be served from the upper tier. Within about 5 seconds, between Japan and four other regions, this was not observed. It does not show that it never happens.
- Part B did not reproduce sharing of simultaneous responses for `no-cache` or `max-age=0`. The documentation says requests are collapsed per data center, and one pattern of timing was tested here.

## Run 3: the rules together (added after run 2)

`src/final.js` combines them: a gateway with caching off that removes tracking parameters, pages that all visitors share with `Cloudflare-CDN-Cache-Control: public, max-age=3600` and a tag, and `no-store` for every page that says nothing. Raw output: [`results/run-3/K.json`](results/run-3/K.json).

- A page that says nothing: bob got alice's page in 20 of 20 pages without the last rule, 0 of 20 with it.
- Item page, 5 pages: a link with another `utm_source` was a `HIT`. One second after a price change the old price was still sent. One second after a purge by tag the new price was sent. The browser received `Cache-Control: no-cache` only; the CDN header and the tag were removed.
- The same Worker under `wrangler dev` (4.173.1) on one computer: bob got bob's page and there was no `Cf-Cache-Status` header. The problem does not show up there.

All Workers were deleted after the runs.

## Limits

One account, one day, one place for everything but part H. This says nothing about the zone cache of Cloudflare, which has its own defaults and does not store HTML by default.

## Run

```bash
npx wrangler deploy -c wrangler.shop.jsonc --var LAB_KEY:<random>
npx wrangler deploy -c wrangler.gate.jsonc
npx wrangler deploy -c wrangler.probe.jsonc --var LAB_KEY:<random>
SUB=<your workers.dev subdomain> LAB_KEY=<random> node measure.mjs A B C D E F H I
```

Part G deploys two more Workers: `SUB=<subdomain> WAIT=30000 OUT=results/run-2 node measure-deploy.mjs default` (and `cross`). Delete all five Workers afterwards.
