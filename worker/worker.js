const SEARCH_API = "https://apis.roblox.com/search-api/omni-search";
const EXPLORE_API = "https://apis.roblox.com/explore-api/v1/get-sorts";
const SORT_CONTENT_API = "https://apis.roblox.com/explore-api/v1/get-sort-content";
const GAMES_API = "https://games.roblox.com/v1/games";
const SEARCH_LIMIT = 200;
const DISCOVERY_TERMS = ["rivals","steal an egg","steal a brainrot","brookhaven","adopt me","blox fruits","blade ball","simulator","obby","roleplay","horror","tycoon","anime","survival","battlegrounds","racing","fighting","pet","new"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Content-Type":"application/json","Cache-Control":"no-store"};
    if (request.method === "OPTIONS") return new Response(null,{headers});
    if (request.method !== "GET") return json({error:"Method not allowed."},405,headers);
    try {
      if (url.pathname === "/api/health") {
        return json({ok:true,service:"Scout Nation Roblox Monitor",source:"Roblox public APIs",database:!!env.DB,storedData:"current game values and current Discord status only",refresh:"30-minute scheduled discovery"},200,headers);
      }
      if (url.pathname === "/api/games") {
        const q=(url.searchParams.get("search")||"").trim().slice(0,80);
        if (!q) return json({success:true,games:[],message:"Enter a game name."},200,headers);
        if(env.DB) {
          await ensureSocialTable(env.DB);
          if(q.length<3) {
            const started=Date.now();
            const result=await env.DB.prepare("SELECT g.universe_id,g.root_place_id AS game_id,g.name,g.creator_name,g.genre,g.player_count,g.visits,g.favorites,g.max_players,s.discord_url,s.status AS discord_status FROM games g LEFT JOIN game_social_links s ON s.universe_id=g.universe_id WHERE instr(lower(g.name),lower(?))>0 ORDER BY CASE WHEN lower(g.name)=lower(?) THEN 0 ELSE 1 END,g.name COLLATE NOCASE LIMIT 200").bind(q,q).all();
            const rows=result.results||[];
            return json({success:true,games:rows,count:rows.length,cached:true,search_ms:Date.now()-started,message:rows.length?"Local catalogue search.":"No matching game in the Scout Nation catalogue yet."},200,headers);
          }
          const started=Date.now();
          await ensureNameIndex(env.DB);
          const grams=uniqueGrams(q.toLowerCase()),marks=grams.map(()=>"?").join(",");
          const matchSql=grams.length===1
            ? "SELECT universe_id FROM game_name_grams WHERE gram=?"
            : "SELECT universe_id FROM game_name_grams WHERE gram IN ("+marks+") GROUP BY universe_id HAVING COUNT(DISTINCT gram)=?";
          const matchArgs=grams.length===1?grams:[...grams,grams.length];
          const sql="WITH exact AS (SELECT universe_id FROM games WHERE lower(name)=lower(?) LIMIT 1), matched AS ("+matchSql+") SELECT g.universe_id,g.root_place_id AS game_id,g.name,g.creator_name,g.genre,g.player_count,g.visits,g.favorites,g.max_players,s.discord_url,s.status AS discord_status FROM games g LEFT JOIN game_social_links s ON s.universe_id=g.universe_id WHERE g.universe_id IN (SELECT universe_id FROM exact) OR (NOT EXISTS (SELECT 1 FROM exact) AND g.universe_id IN (SELECT universe_id FROM matched) AND instr(lower(g.name),lower(?))>0) ORDER BY CASE WHEN lower(g.name)=lower(?) THEN 0 ELSE 1 END,g.name COLLATE NOCASE LIMIT 200";
          const result=await env.DB.prepare(sql).bind(q,...matchArgs,q,q).all();
          const rows=result.results||[];
          return json({success:true,games:rows,count:rows.length,cached:true,exact:rows.length===1&&String(rows[0].name).toLowerCase()===q.toLowerCase(),search_ms:Date.now()-started,message:rows.length?"Indexed local catalogue search.":"No matching game in the Scout Nation catalogue yet."},200,headers);
        }
        const data=await searchRoblox(q,url.searchParams.get("cursor")||"");
        const games=await hydrate(data.items,{checkDiscord:false});
        return json({success:true,games,count:games.length,nextPageCursor:data.next,message:"Live Roblox search fallback."},200,headers);
      }
      if (url.pathname === "/api/trending") {
        if(env.DB) {
          await ensureSocialTable(env.DB);
          let rows=await getCurrentGames(env.DB);
          if(!rows.length) {
            const games=dedupe(await discover()).slice(0,SEARCH_LIMIT);
            await saveCurrentGames(env.DB,games);
            rows=await getCurrentGames(env.DB);
          }
          return json({success:true,games:rows,count:rows.length,cached:true,source:"Current Scout Nation catalogue",message:"Showing the latest game values. Monitoring refreshes every 30 minutes."},200,headers);
        }
        const games=dedupe(await discover()).slice(0,SEARCH_LIMIT);
        return json({success:true,games,count:games.length,source:"Roblox Explore charts",message:"Initial discovery completed."},200,headers);
      }
      if (url.pathname === "/api/discord-test") {
        const id=(url.searchParams.get("universeId")||"").replace(/\D/g,"");
        if(!id) return json({success:false,error:"A numeric universeId is required."},400,headers);
        const result=await checkDiscordUniverse(id);
        if(env.DB && result.status!=="unverified") {
          await ensureSocialTable(env.DB);
          await env.DB.prepare("INSERT INTO game_social_links(universe_id,discord_url,status,checked_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(universe_id) DO UPDATE SET discord_url=excluded.discord_url,status=excluded.status,checked_at=excluded.checked_at")
            .bind(id,result.discord_url,result.status).run();
        }
        return json({success:true,universe_id:id,...result,source:"Roblox public social-links endpoint"},200,headers);
      }
      return json({error:"Route not found."},404,headers);
    } catch(error) {
      return json({error:"Roblox monitor request failed.",detail:String(error?.message||error)},502,headers);
    }
  },
  async scheduled(event,env,ctx) {
    ctx.waitUntil((async()=>{
      const games=dedupe(await discover());
      if(env.DB) {
        await ensureSocialTable(env.DB);
        await saveCurrentGames(env.DB,games);
        await backfillNameIndex(env.DB,50);
      }
    })());
  }
};

async function roblox(url) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort("Roblox request timed out"),5000);
  try {
    const r=await fetch(url,{headers:{"Accept":"application/json","User-Agent":"ScoutNationMonitor/1.0"},signal:controller.signal});
    if(!r.ok) throw new Error("Roblox returned HTTP "+r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
async function searchRoblox(query,pageToken="") {
  const u=new URL(SEARCH_API);u.searchParams.set("SearchQuery",query);u.searchParams.set("SessionId",crypto.randomUUID());u.searchParams.set("pageType","all");
  if(pageToken)u.searchParams.set("pageToken",pageToken);
  const d=await roblox(u);
  return {items:collectCandidates(d),next:d.nextPageToken||null};
}
function collectCandidates(root) {
  const out=[],seen=new Set(),stack=[root];
  while(stack.length){const v=stack.pop();if(!v||typeof v!=="object")continue;if(Array.isArray(v)){stack.push(...v);continue}
    const id=v.universeId??v.universe_id??v.id;
    if(id&&/^\d+$/.test(String(id))&&(v.name||v.title)&&!seen.has(String(id))){seen.add(String(id));out.push(v)}
    for(const child of Object.values(v))if(child&&typeof child==="object")stack.push(child);
  }return out;
}
async function discover() {
  const session=crypto.randomUUID(),ids=[];
  try {
    const u=new URL(EXPLORE_API);u.searchParams.set("sessionId",session);u.searchParams.set("device","computer");u.searchParams.set("country","all");
    const sorts=await roblox(u);
    const list=Array.isArray(sorts.sorts)?sorts.sorts:Array.isArray(sorts)?sorts:[];
    const chartJobs=list.slice(0,6).map(async s=>{
      const id=s.sortId||s.id;if(!id)return [];
      const p=new URL(SORT_CONTENT_API);p.searchParams.set("sessionId",session);p.searchParams.set("sortId",id);
      try{return collectCandidates(await roblox(p));}catch{return [];}
    });
    for(const group of await Promise.all(chartJobs))ids.push(...group);
  } catch {}
  const searchResults=await Promise.all(DISCOVERY_TERMS.map(async term=>{
    try{return (await searchRoblox(term)).items;}catch{return [];}
  }));
  for(const group of searchResults)ids.push(...group);
  const candidates=dedupe(ids);
  if(!candidates.length) throw new Error("Roblox discovery returned no usable games. Roblox may be rate-limiting or have changed its public response.");
  return hydrate(candidates.slice(0,SEARCH_LIMIT));
}
async function hydrate(items,{checkDiscord=true}={}) {
  const ids=[...new Set(items.map(x=>String(x.universeId??x.universe_id??x.id??"")).filter(x=>/^\d+$/.test(x)))].slice(0,SEARCH_LIMIT);
  if(!ids.length)return [];
  const batches=[];
  for(let i=0;i<ids.length;i+=50){const u=new URL(GAMES_API);u.searchParams.set("universeIds",ids.slice(i,i+50).join(","));batches.push(roblox(u).catch(()=>({data:[]})));}
  const responses=await Promise.all(batches);
  const games=responses.flatMap(d=>(d.data||[]).map(g=>{
    const links=Array.isArray(g.socialLinks)?g.socialLinks:[];
    const discord=links.find(x=>isDiscordLink(x));
    const socialKnown=Array.isArray(g.socialLinks);
    return {game_id:String(g.rootPlaceId||""),universe_id:String(g.id),name:g.name||"Unknown experience",creator_name:g.creator?.name||"Unknown creator",player_count:Number(g.playing)||0,visits:Number(g.visits)||0,favorites:Number(g.favoritedCount)||0,max_players:Number(g.maxPlayers)||0,genre:g.genre||g.genre_l1||"Unknown",discord_url:discord?.url||null,discord_status:discord?"available":socialKnown?"unavailable":"unverified"};
  })).filter(g=>g.game_id&&g.universe_id);
  if(checkDiscord) await enrichDiscord(games);
  return games;
}
function isDiscordLink(link) {
  const type=String(link?.type||link?.socialMediaType||link?.socialLinkType||"").toLowerCase().replace(/[ _-]/g,"");
  if(type==="discord") return true;
  try {
    const host=new URL(String(link?.url||"")).hostname.toLowerCase();
    return host==="discord.gg"||host.endsWith(".discord.gg")||host==="discord.com"||host.endsWith(".discord.com")||host==="discordapp.com"||host.endsWith(".discordapp.com");
  } catch { return false; }
}
async function checkDiscordUniverse(universeId) {
  try {
    const response=await fetch("https://games.roblox.com/v1/games/"+encodeURIComponent(universeId)+"/social-links/list",{
      headers:{"Accept":"application/json","User-Agent":"ScoutNationMonitor/1.0"}
    });
    if(!response.ok) return {status:"unverified",discord_url:null,http_status:response.status,reason:"Roblox did not allow the request or returned an error."};
    const data=await response.json();
    if(!data||!Array.isArray(data.data)) return {status:"unverified",discord_url:null,http_status:response.status,reason:"Roblox returned an unexpected response."};
    const found=data.data.find(isDiscordLink);
    return {status:found?"available":"unavailable",discord_url:found?.url||null,http_status:response.status,reason:found?"Discord link found.":"No Discord link was listed in the successful response."};
  } catch(error) {
    return {status:"unverified",discord_url:null,http_status:null,reason:String(error?.message||"Request failed").slice(0,120)};
  }
}
async function enrichDiscord(games) {
  let next=0;
  const workers=Array.from({length:Math.min(8,games.length)},async()=>{
    while(next<games.length) {
      const g=games[next++];
      const result=await checkDiscordUniverse(g.universe_id);
      g.discord_url=result.discord_url;
      g.discord_status=result.status;
    }
  });
  await Promise.all(workers);
}
async function ensureSocialTable(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS game_social_links(universe_id TEXT PRIMARY KEY,discord_url TEXT,status TEXT NOT NULL DEFAULT 'unverified',checked_at TEXT)").run();
}
async function ensureNameIndex(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS game_name_grams(gram TEXT NOT NULL,universe_id TEXT NOT NULL,PRIMARY KEY(gram,universe_id))").run();
  await db.prepare("DROP INDEX IF EXISTS idx_game_name_grams_gram").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_games_name_lower ON games(lower(name))").run();
}
function uniqueGrams(value) {
  if(value.length<3)return [];
  const out=new Set();
  for(let i=0;i<=value.length-3;i++)out.add(value.slice(i,i+3));
  return [...out];
}
async function saveNameGrams(db,universeId,name) {
  const grams=uniqueGrams(String(name||"").toLowerCase());
  if(grams.length) await db.batch(grams.map(gram=>db.prepare("INSERT OR IGNORE INTO game_name_grams(gram,universe_id) VALUES(?,?)").bind(gram,universeId)));
}
async function backfillNameIndex(db,limit=50) {
  const rows=await db.prepare("SELECT g.universe_id,g.name FROM games g WHERE NOT EXISTS (SELECT 1 FROM game_name_grams x WHERE x.universe_id=g.universe_id) LIMIT ?").bind(limit).all();
  for(const row of rows.results||[]) await saveNameGrams(db,row.universe_id,row.name);
}
async function saveCurrentGames(db,games) {
  await ensureSocialTable(db);
  await ensureNameIndex(db);
  const now=new Date().toISOString().replace("T"," ").replace("Z","");
  for(const g of games) {
    await db.prepare("INSERT INTO games(universe_id,root_place_id,name,creator_name,genre,player_count,visits,favorites,max_players) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(universe_id) DO UPDATE SET root_place_id=excluded.root_place_id,name=excluded.name,creator_name=excluded.creator_name,genre=excluded.genre,player_count=excluded.player_count,visits=excluded.visits,favorites=excluded.favorites,max_players=excluded.max_players")
      .bind(g.universe_id,g.game_id,g.name,g.creator_name,g.genre,g.player_count,g.visits,g.favorites,g.max_players).run();
    await saveNameGrams(db,g.universe_id,g.name);
    if(g.discord_status!=="unverified") {
      await db.prepare("INSERT INTO game_social_links(universe_id,discord_url,status,checked_at) VALUES(?,?,?,?) ON CONFLICT(universe_id) DO UPDATE SET discord_url=excluded.discord_url,status=excluded.status,checked_at=excluded.checked_at")
        .bind(g.universe_id,g.discord_url||null,g.discord_status,now).run();
    }
  }
}
async function getCurrentGames(db) {
  const result=await db.prepare("SELECT g.universe_id,g.root_place_id AS game_id,g.name,g.creator_name,g.genre,g.player_count,g.visits,g.favorites,g.max_players,s.discord_url,COALESCE(s.status,'unverified') AS discord_status FROM games g LEFT JOIN game_social_links s ON s.universe_id=g.universe_id ORDER BY g.player_count DESC LIMIT 200").all();
  return result.results||[];
}
function dedupe(items) {
  const m=new Map();
  for(const x of items){const id=String(x.universeId??x.universe_id??x.id??"");if(id&&!m.has(id))m.set(id,x);}
  return [...m.values()];
}
function json(data,status,headers) {
  return new Response(JSON.stringify(data),{status,headers});
}
