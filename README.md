# SCOUT NATION — Roblox Game Monitor

A mobile-first Roblox experience discovery and scouting website.

## Features
- Search Roblox experiences by name, creator or returned ID.
- Discover a limited set of public experiences through Roblox search and Explore charts.
- Show current player count, visits, creator, genre and public Discord links when Roblox provides them.
- Filter by genre, CCU range, visits range and Discord status.
- Sort by most/fewest players, most/fewest visits, or game name.
- Personal browser-only watchlist, limited to five games.
- Eight appearance themes and a Low RAM setting.
- Refresh currently displayed discovery results every 30 minutes while the page is open.

## Cost and storage
- No application database is required.
- No paid API, paid AI service, account service or external backend database is required.
- Watchlist and appearance preferences stay in the visitor's browser.
- No search history, activity history, login history, snapshots, or historical player graphs are stored.
- No scheduled background jobs or database writes are configured.
- The project is designed for Cloudflare Workers Free and GitHub Actions on this public repository. Provider limits and plan terms can change; check your provider dashboard for usage.

## Data limitations
Roblox public endpoints are undocumented/subject to change and rate limits. Discovery returns a limited set of public results; it does not guarantee coverage of 100,000+ experiences. Discord checks are attempted for the first 20 returned games to limit public API requests; remaining games may show as unverified. Current player counts are point-in-time values. The High/Medium/Low potential label is a heuristic based on current CCU, visits, favorites and update recency; it is not proof of growth. Genuine rising-game detection is not provided because no historical measurements are stored.

## Local development
```sh
npm install
npm run check
npx wrangler dev
``

## Deployment
The GitHub Actions workflow deploys the `main` branch to Cloudflare when relevant files change. It requires two repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token with permission to deploy Workers.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns the Worker.

Add them under GitHub repository **Settings → Secrets and variables → Actions → New repository secret**. Never put API tokens in source files or commit them. Once both secrets are configured, pushes to `main` run syntax checks and deploy with Wrangler. You can also start the workflow manually from the **Actions** tab.

For a manual deployment, run `npm install` and then `npx wrangler deploy` after authenticating Wrangler with the same Cloudflare account.
