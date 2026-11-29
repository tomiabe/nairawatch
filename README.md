# NairaWatch

NairaWatch helps people explore Nigerian naira exchange rates, convert currencies and follow economic indicators. The interface identifies reported quotes, derived rates and estimates. Rates can vary by provider and location, so confirm a quote before a transaction.

## Run locally

Use Node.js 22.18 or later and npm. Node.js 24 is used in the deployment workflow.

```sh
npm ci
npm run dev:full
```

This starts the Cloudflare Worker locally on port 8787 and the Vite frontend on port 5173. Open the address Vite prints, usually `http://localhost:5173/nairawatch/`. The local Worker uses isolated local KV data. Stop both processes with Ctrl+C.

To run only the frontend, use `npm run dev`. Without an API at port 8787 or `VITE_API_URL` in `.env.local`, it shows fallback estimates. To use a remote Worker instead, set `VITE_API_URL` to its full rates endpoint, such as `https://your-worker.workers.dev/api/rates`. The corresponding history endpoint is derived from the same URL.

## AI and rate sources

The Cloudflare Worker tries available market data first and uses the reference feed to derive rates for currencies without direct quotes. Luno's USDT/NGN quote is a proxy, not a cash USD quote. If market sources fail and a reference rate and an AI provider key are available, the Worker can produce clearly labelled AI estimates. Model-generated source names are not treated as verified sources. Fallback estimates do not trigger alerts or enter rate history.

For local AI testing, copy `.dev.vars.example` to `.dev.vars` and enter at least one provider key there. This file is ignored by Git and must not be shared. The Worker accepts `GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENROUTER_API_KEY`; `MANSA_API_KEY` is optional for a market source. Provider and model settings are documented in `worker/index.ts`. No key is needed to run the app with market data or fallback estimates.

For production, set provider keys as **Cloudflare Worker secrets** in the existing Worker, rather than in frontend environment variables. Set the GitHub Actions secret `VITE_API_URL` to the deployed Worker's rates endpoint. These settings and a Worker deployment must be verified in the relevant accounts before V2 is released. The optional Vercel endpoint uses the same rate logic but does not provide Cloudflare KV history.

## Checks

```sh
npm test
npx tsc --noEmit
npm run build
```

Browser alerts are stored on the device, require browser notification permission, and are checked while the tab is open when rates refresh. The World Bank indicators require internet access and show the reporting year of each value.

## Deployment and search

The GitHub Pages workflow builds on pushes to `main`. The configured canonical address is `https://tomiabe.github.io/nairawatch/`, and the existing Google Analytics measurement ID remains in `index.html`. The sitemap is available at `/nairawatch/sitemap.xml`. GitHub Pages project sites cannot control the host-level `/robots.txt`; submit the sitemap in the search console for the canonical site if desired.

The `v1` branch preserves the previous main revision locally. V2 remains on the `V2` branch until it is reviewed and released.
