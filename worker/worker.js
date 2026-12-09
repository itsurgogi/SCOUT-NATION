export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (url.pathname === "/api/health") {
      return json({
        ok: true,
        service: "Scout Nation API"
      }, 200, corsHeaders);
    }

    if (url.pathname === "/api/games" && request.method === "GET") {
      try {
        const keyword = (url.searchParams.get("search") || "")
          .trim()
          .slice(0, 60);

        const page = Math.max(
          1,
          Math.min(10, Number(url.searchParams.get("page")) || 1)
        );

        const robloxURL = new URL(
          "https://games.roblox.com/v1/games/list"
        );

        robloxURL.searchParams.set("model.keyword", keyword);
        robloxURL.searchParams.set("model.pageNumber", String(page));
        robloxURL.searchParams.set("model.pageSize", "30");
        robloxURL.searchParams.set("model.sortOrder", "1");
        robloxURL.searchParams.set("model.gameFilter", "1");
        robloxURL.searchParams.set(
          "model.isPaidAccessFilterEnabled",
          "false"
        );

        const response = await fetch(robloxURL.toString(), {
          headers: {
            "Accept": "application/json",
            "User-Agent": "ScoutNationGameMonitor/1.0"
          }
        });

        if (!response.ok) {
          return json({
            error: "Roblox game service is temporarily unavailable.",
            games: []
          }, 502, corsHeaders);
        }

        const result = await response.json();

        const rawGames = Array.isArray(result.games)
          ? result.games
          : Array.isArray(result.data)
            ? result.data
            : [];

        const games = rawGames.map(game => ({
          game_id: String(game.placeId || game.id || ""),
          name: game.name || "Unknown Game",
          creator_name:
            game.creatorName ||
            game.creator?.name ||
            "Unknown creator",
          creator_id:
            game.creatorId ||
            game.creator?.id ||
            null,
          player_count:
            Number(game.playerCount ?? game.playing ?? 0),
          visits:
            Number(game.totalVisits ?? game.visits ?? 0),
          universe_id:
            game.universeId || null,

          // Discord details have not been independently verified.
          discord_url: null,
          discord_status: "unverified",
          discord_verified: false
        })).filter(game => game.game_id);

        return json({
          success: true,
          games,
          count: games.length,
          page,
          search: keyword,
          source: "Roblox public games API",
          updated_at: new Date().toISOString()
        }, 200, corsHeaders);

      } catch (error) {
        return json({
          error: "Unable to retrieve Roblox game data.",
          games: []
        }, 500, corsHeaders);
      }
    }

    return json({
      error: "Route not found."
    }, 404, corsHeaders);
  },

  async scheduled(event, env, ctx) {
    // Scheduled discovery and persistent game collection
    // will be added when we configure the database.
  }
};

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers
  });
}
