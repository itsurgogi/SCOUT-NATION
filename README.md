# SCOUT NATION — Roblox Game Monitor

A mobile-first public Roblox experience discovery interface built for Scout Nation.

## Included in this rebuild
- Eight persistent themes with live preview, Apply and Cancel.
- Search by game name, creator or returned game ID.
- Genre, CCU, visits and Discord-status filters.
- Sorting by live players, visits and name.
- Browser-local personal watchlist (maximum five games; not synced across devices).
- Cloudflare Worker API proxy for Roblox public search and game details.
- 30-minute browser refresh while a search is active.

## Important data limitations
- Roblox public search and discovery endpoints are not a stable, fully documented catalogue API and may change or rate-limit requests.
- The old `games.roblox.com/v1/games/list` endpoint is deprecated; this project uses Roblox's newer public omni-search endpoint and the public universe-details endpoint.
- An empty search intentionally does not pretend to have loaded all Roblox experiences. Enter a keyword to request results.
- Discord availability is always marked **Unverified** unless separately verified. This build does not crawl Discord links.
- Historical CCU snapshots, 24-hour/7-day/30-day growth, automatic discovery sweeps and guaranteed 100,000+ coverage are not implemented. They require persistent storage and a reliable scheduled ingestion pipeline. No growth values are fabricated.
- The watchlist is stored in the visitor's browser only. Clearing browser site data removes it; it does not sync between devices.

## Local development
Install dependencies with `npm install`, then run `npx wrangler dev`.

## Deploy
Run `npm run deploy` after reviewing and testing the branch. The Cloudflare Worker uses the static assets in `public/`.

## Branch workflow
This rebuild is being developed on `rebuild/scout-nation-v2`. The `main` branch remains unchanged until the branch is reviewed and merged.
