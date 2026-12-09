const ROBLOX_SEARCH = "https://apis.roblox.com/search-api/omni-search";
const ROBLOX_DETAILS = "https://games.roblox.com/v1/games";
const ROBLOX_SORTS = "https://apis.roblox.com/explore-api/v1/get-sorts";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    };
    if (request.method === "OPTIONS") return new Response(null, {headers});
    if (request.method !== "GET") return json({error:"Method not allowed."},405,headers);

    if (url.pathname === "/api/health") {
      return json({ok:true,service:"Scout Nation API",dataSource:"Roblox public web endpoints",history:"not configured"},200,headers);
    }

    if (url.pathname === "/api/games") {
      const query = (url.searchParams.get("search") || "").trim().slice(0,80);
      if (!query) {
        return json({
          success:true,games:[],nextPageCursor:null,
          message:"Enter a game name, creator or keyword to search Roblox. Automatic catalogue discovery and historical snapshots are not enabled yet."
        },200,headers);
      }
      try {
        const searchUrl = new URL(ROBLOX_SEARCH);
        searchUrl.searchParams.set("SearchQuery",query);
        searchUrl.searchParams.set("SessionId",crypto.randomUUID());
        const searchResponse = await fetch(searchUrl.toString(),{
          headers:{"Accept":"application/json","User-Agent":"ScoutNationGameMonitor/1.0"}
        });
        if (!searchResponse.ok) {
          return json({error:"Roblox search is temporarily unavailable.",games:[]},502,headers);
        }
        const searchData = await searchResponse.json();
        const candidates = collectCandidates(searchData);
        const ids = [...new Set(candidates.map(x=>String(x.universeId||x.universe_id||"")).filter(x=>/^\d+$/.test(x)))].slice(0,50);
        if (!ids.length) {
          return json({success:true,games:[],nextPageCursor:null,message:"Roblox search returned no usable game results. Try another keyword."},200,headers);
        }
        const detailsUrl = new URL(ROBLOX_DETAILS);
        detailsUrl.searchParams.set("universeIds",ids.join(","));
        const detailResponse = await fetch(detailsUrl.toString(),{
          headers:{"Accept":"application/json","User-Agent":"ScoutNationGameMonitor/1.0"}
        });
        if (!detailResponse.ok) return json({error:"Roblox game details are temporarily unavailable.",games:[]},502,headers);
        const detailData = await detailResponse.json();
        const games = (Array.isArray(detailData.data)?detailData.data:[]).map(g=>({
          game_id:String(g.rootPlaceId||g.id||""),
          universe_id:String(g.id||""),
          name:g.name||"Unknown experience",
          creator_name:g.creator?.name||"Unknown creator",
          creator_id:g.creator?.id||null,
          creator_type:g.creator?.type||null,
          player_count:Number(g.playing)||0,
          visits:Number(g.visits)||0,
          max_players:Number(g.maxPlayers)||0,
          genre:g.genre||g.genre_l1||"Unknown",
          created:g.created||null,
          updated:g.updated||null,
          discord_url:null,
          discord_status:"unverified",
          discord_verified:false,
          source:"Roblox public search and game details"
        })).filter(g=>g.game_id);
        return json({
          success:true,games,count:games.length,nextPageCursor:null,
          search:query,source:"Roblox public search and game details",
          updated_at:new Date().toISOString(),
          message:"Results are current Roblox public API data. Discord status is unverified unless independently confirmed."
        },200,headers);
      } catch (error) {
        return json({error:"Unable to retrieve Roblox game data.",games:[]},502,headers);
      }
    }
    return json({error:"Route not found."},404,headers);
  },

  async scheduled(event, env, ctx) {
    // No historical database is bound yet. Do not fabricate snapshots or growth figures.
  }
};

function collectCandidates(root) {
  const found=[];
  const seen=new Set();
  const stack=[root];
  while(stack.length) {
    const value=stack.pop();
    if(!value||typeof value!=="object") continue;
    if(Array.isArray(value)) { for(const item of value) stack.push(item); continue; }
    const name=value.name||value.title;
    const universe=value.universeId||value.universe_id;
    if(name&&universe&&/^\d+$/.test(String(universe))&&!seen.has(String(universe))) {
      seen.add(String(universe));
      found.push(value);
    }
    for(const [key,child] of Object.entries(value)) {
      if(child&&typeof child==="object") stack.push(child);
    }
  }
  return found;
}

function json(data,status,headers) {
  return new Response(JSON.stringify(data),{status,headers});
}