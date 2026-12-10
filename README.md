# SCOUT NATION — Roblox Game Monitor

A mobile-first Roblox game discovery website for Scout Nation.

## Features
- Search Roblox experiences and creators using Roblox public search.
- Display current player count, visits, creator, genre and available public Discord links.
- Filter by genre, CCU, visits and Discord status.
- Sort by current players, visits or game name.
- Personal browser-only watchlist, limited to five games.
- Eight appearance themes and a Low RAM setting.
- Explore-chart discovery and current public game details.

## Cost and storage
- No application database, paid API, paid AI service, account service or external backend database is required.
- The watchlist and appearance preferences stay in the visitor's browser.
- No search history, activity history, login history, snapshots or historical player graphs are stored.
- No scheduled database jobs or background catalogue writes are configured.

## Data limitations
Roblox public endpoints are not a guaranteed complete catalogue and may change or rate-limit requests. Discovery returns a limited set of public results; it does not guarantee coverage of 100,000+ experiences. Discord is shown as available or unavailable only when Roblox returns social-link data; otherwise it is unverified. Genuine rising-game or growth detection is not available without comparing stored measurements over time, so no fake growth ranking is shown.

## Local development
Run `npm install`, then `npx wrangler dev`.

## Deploy
Run `npm run deploy` after testing. The Cloudflare Worker serves the static files in `public/` and proxies public Roblox requests.
