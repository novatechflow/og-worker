# novatechflow og-worker

Share cards (Open Graph and Twitter images) for www.novatechflow.com.

- `src/index.js` is a Cloudflare Worker that renders a 1200x630 PNG per post:
  `https://og.novatechflow.com/card?title=<post title>&topic=<topic label>`
- `docs/default.png` is the static default card for the homepage and all other pages,
  served by GitHub Pages at `https://novatechflow.github.io/og-worker/default.png`.
  `docs/default.svg` is its source.

## How the Worker works

- Rendering uses [workers-og](https://github.com/kvnang/workers-og) (satori plus resvg-wasm). No browser.
- Font is Inter (SIL Open Font License, see `src/fonts/Inter-OFL-LICENSE.txt`), bundled into the Worker.
- `title` is required (falls back to "novatechflow"). Control characters and HTML tags are stripped,
  whitespace is collapsed, and it is capped at 140 characters. The title wraps to at most 3 lines;
  the font size steps down from 76px to 50px, and anything longer is cut with an ellipsis.
- `topic` is optional and only accepts the four site topics: `Kafka and Streaming`,
  `Data and AI Platforms`, `Open Source Tools`, `Science` (case-insensitive). Anything else is ignored.
- Responses carry `Cache-Control: public, max-age=31536000, immutable` and are stored in the
  Cloudflare edge cache under a normalized key, so each title renders once per location.
  Bump `CARD_VERSION` in `src/index.js` after a design change to invalidate old cards.
- If rendering ever fails, the Worker redirects to the default card (`DEFAULT_CARD_URL` in `wrangler.toml`).
- Only `GET`/`HEAD` on `/card` (or `/card.png`) are served; everything else is 404 or 405.

The bundle is about 1.3 MB gzipped, inside the 3 MB limit of the Workers free plan.

## Local test

```
npm install
npx wrangler dev
# open http://localhost:8787/card?title=Most%20Kafka%20connection%20problems%20are%20not%20Kafka%20problems%20at%20all&topic=Open%20Source%20Tools
```

The log line "Already initialized. The initWasm() function can be used only once." is harmless noise
from workers-og on warm requests; the image still renders.

## Deploy

Needs the Cloudflare account that holds the `novatechflow.com` zone.

```
npm install
npx wrangler login        # or export CLOUDFLARE_API_TOKEN=...
npx wrangler deploy
```

`wrangler.toml` declares `og.novatechflow.com` as a Custom Domain, so the deploy creates the
proxied DNS record and the certificate by itself. Make sure there is no existing DNS record named
`og` in the zone first, or the deploy will refuse.

An API token for a non-interactive deploy needs these permissions:
Account: Workers Scripts Edit; Zone (novatechflow.com): Workers Routes Edit, DNS Edit, Zone Read.

Check after deploy:

```
curl -sI "https://og.novatechflow.com/card?title=Hello&topic=Science"
# expect: HTTP/2 200, content-type: image/png
```

Then switch the Blogger theme so post pages use the Worker URL (see the snippet kept with the site notes).
