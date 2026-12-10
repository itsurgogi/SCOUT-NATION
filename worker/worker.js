const SEARCH_API = "https://apis.roblox.com/search-api/omni-search";
const EXPLORE_API = "https://apis.roblox.com/explore-api/v1/get-sorts";
const SORT_CONTENT_API = "https://apis.roblox.com/explore-api/v1/get-sort-content";
const GAMES_API = "https://games.roblox.com/v1/games";
const SEARCH_LIMIT = 200;
const DISCOVERY_TERMS = ["rivals","simulator","obby","roleplay","horror","tycoon","anime","survival"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    const headers = {"Content-Type":"application/json","Cache-Control":"no-store"};
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (request.method !== "GET") return json({error:"Method not allowed."},405,headers);

    try {
      if (url.pathname === "/api/health") {
        return json({ok:true,service:"Scout Nation Roblox Monitor",source:"Roblox public APIs",database:false,storage:"none"},200,headers);
      }
      if (url.pathname === "/api/games") {
        const query=(url.searchParams.get("search")||"").trim().slice(0,80);
        if (!query) return json({success:true,games:[],nextPageCursor:null,message:"Enter a game name, creator or keyword to search Roblox."},200,headers);
        const data=await searchRoblox(query,url.searchParams.get("cursor")||"");
        const games=await hydrate(data.items);
        return json({success:true,games,count:games.length,nextPageCursor:data.next,source:"Roblox public search and game details",updated_at:new Date().toISOString()},200,headers);
      }
      if (url.pathname === "/api/trending") {
        const games=dedupe(await discover()).slice(0,SEARCH_LIMIT);
        return json({success:true,games,count:games.length,source:"Roblox Explore charts and public search",message:"Showing current public Roblox results. No historical data is stored."},200,headers);
      }
      return json({error:"Route not found."},404,headers);
    } catch(error) {
      return json({error:"Roblox monitor request failed.",detail:String(error?.message||error).slice(0,180),games:[]},502,headers);
    }
  }
};

async function roblox(url) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort("Roblox request timed out"),5000);
  try {
    const response=await fetch(url,{headers:{"Accept":"application/json","User-Agent":"ScoutNationMonitor/1.0"},signal:controller.signal});
    if(!response.ok) throw new Error("Roblox returned HTTP "+response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function searchRoblox(query,pageToken="") {
  const url=new URL(SEARCH_API);
  url.searchParams.set("SearchQuery",query);
  url.searchParams.set("SessionId",crypto.randomUUID());
  url.searchParams.set("pageType","all");
  if(pageToken) url.searchParams.set("pageToken",pageToken);
  const data=await roblox(url);
  return {items:collectCandidates(data),next:data.nextPageToken||null};
}

function collectCandidates(root) {
  const found=[],seen=new Set(),stack=[root];
  while(stack.length) {
    const value=stack.pop();
    if(!value||typeof value!=="object") continue;
    if(Array.isArray(value)) { stack.push(...value); continue; }
    const id=value.universeId??value.universe_id??value.id;
    if(id&&/^\d+$/.test(String(id))&&(value.name||value.title)&&!seen.has(String(id))) {
      seen.add(String(id));
      found.push(value);
    }
    for(const child of Object.values(value)) if(child&&typeof child==="object") stack.push(child);
  }
  return found;
}

async function discover() {
  const session=crypto.randomUUID(),candidates=[];
  try {
    const url=new URL(EXPLORE_API);
    url.searchParams.set("sessionId",session);
    url.searchParams.set("device","computer");
    url.searchParams.set("country","all");
    const sorts=await roblox(url);
    const list=Array.isArray(sorts.sorts)?sorts.sorts:Array.isArray(sorts)?sorts:[];
    const jobs=list.slice(0,6).map(async sort=>{
      const id=sort.sortId||sort.id;
      if(!id) return [];
      const page=new URL(SORT_CONTENT_API);
      page.searchParams.set("sessionId",session);
      page.searchParams.set("sortId",id);
      try { return collectCandidates(await roblox(page)); } catch { return []; }
    });
    for(const group of await Promise.all(jobs)) candidates.push(...group);
  } catch {}
  const searches=await Promise.all(DISCOVERY_TERMS.map(async term=>{
    try { return (await searchRoblox(term)).items; } catch { return []; }
  }));
  for(const group of searches) candidates.push(...group);
  const unique=dedupe(candidates);
  if(!unique.length) throw new Error("Roblox discovery returned no usable games. Roblox may be rate-limiting or have changed its public response.");
  return hydrate(unique.slice(0,SEARCH_LIMIT));
}

async function hydrate(items) {
  const ids=[...new Set(items.map(item=>String(item.universeId??item.universe_id??item.id??"")).filter(id=>/^\\d+$/.test(id)))].slice(0,SEARCH_LIMIT);
  if(!ids.length) return [];
  const jobs=[];
  for(let i=0;i<ids.length;i+=50) {
    const url=new URL(GAMES_API);
    url.searchParams.set("universeIds",ids.slice(i,i+50).join(","));
    jobs.push(roblox(url).catch(()=>({data:[]})));
  }
  const responses=await Promise.all(jobs);
  const games=responses.flatMap(data=>(data.data||[]).map(game=>({
    game_id:String(game.rootPlaceId||""),
    universe_id:String(game.id||""),
    name:game.name||"Unknown experience",
    creator_name:game.creator?.name||"Unknown creator",
    creator_id:game.creator?.id||null,
    creator_type:game.creator?.type||null,
    player_count:Number(game.playing)||0,
    visits:Number(game.visits)||0,
    favorites:Number(game.favoritedCount)||0,
    max_players:Number(game.maxPlayers)||0,
    genre:game.genre||game.genre_l1||"Unknown",
    created:game.created||null,
    updated:game.updated||null,
    discord_url:null,
    discord_status:"unverified"
  }))).filter(game=>game.game_id&&game.universe_id);

  // Enrich only the first 20 results to stay within Cloudflare's free subrequest budget.
  for(let i=0;i<Math.min(games.length,20);i+=8) {
    await Promise.all(games.slice(i,i+8).map(async game=>{
      const url="https://games.roblox.com/v1/games/"+encodeURIComponent(game.universe_id)+"/social-links";
      try {
        const data=await roblox(url);
        const links=Array.isArray(data.data)?data.data:[];
        const discord=links.find(isDiscordLink);
        game.discord_url=discord?.url||null;
        game.discord_status=discord?"available":"unavailable";
      } catch {
        game.discord_status="unverified";
      }
    }));
  }
  return games;
}

function isDiscordLink(link) {
  const type=String(link?.type||link?.socialMediaType||link?.socialLinkType||"").toLowerCase().replace(/[ _-]/g,"");
  if(type==="discord") return true;
  try {
    const host=new URL(String(link?.url||"")).hostname.toLowerCase();
    return host==="discord.gg"||host.endsWith(".discord.gg")||host==="discord.com"||host.endsWith(".discord.com")||host==="discordapp.com"||host.endsWith(".discordapp.com");
  } catch {
    return false;
  }
}

function dedupe(items) {
  const map=new Map();
  for(const item of items) {
    const id=String(item.universeId??item.universe_id??item.id??"");
    if(id&&!map.has(id)) map.set(id,item);
  }
  return [...map.values()];
}

function json(data,status,headers) {
  return new Response(JSON.stringify(data),{status,headers});
}