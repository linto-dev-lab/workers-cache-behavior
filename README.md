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

## Limits

One account, one day, one place for everything but part H. This says nothing about the zone cache of Cloudflare, which has its own defaults and does not store HTML by default.

## Run

```bash
npx wrangler deploy -c wrangler.shop.jsonc --var LAB_KEY:<random>
npx wrangler deploy -c wrangler.gate.jsonc
npx wrangler deploy -c wrangler.probe.jsonc --var LAB_KEY:<random>
SUB=<your workers.dev subdomain> LAB_KEY=<random> node measure.mjs A B C D E F H I
```

Delete the three Workers afterwards.
