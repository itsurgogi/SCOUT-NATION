const SEARCH_API = "https://apis.roblox.com/search-api/omni-search";
const EXPLORE_API = "https://apis.roblox.com/explore-api/v1/get-sorts";
const SORT_CONTENT_API = "https://apis.roblox.com/explore-api/v1/get-sort-content";
const GAMES_API = "https://games.roblox.com/v1/games";
const SEARCH_LIMIT = 200;
const DISCOVERY_TERMS = ["rivals","steal an egg","steal a brainrot","brookhaven","adopt me","blox fruits","blade ball","simulator","obby","roleplay","horror","tycoon","anime","survival","battlegrounds","racing","fighting","pet","new"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/connect/roblox") return startRobloxOAuth(request, env);
    if (url.pathname === "/oauth/callback") return finishRobloxOAuth(request, env);
    if (url.pathname === "/privacy") return policyPage("privacy");
    if (url.pathname === "/terms") return policyPage("terms");
    if (url.pathname === "/api/me") return currentRobloxUser(request, env);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Content-Type":"application/json","Cache-Control":"no-store"};
    if (request.method === "OPTIONS") return new Response(null,{headers});
    if (request.method !== "GET") return json({error:"Method not allowed."},405,headers);
    try {
      if (url.pathname === "/api/health") return json({ok:true,service:"Scout Nation Roblox Monitor",source:"Roblox public APIs",database:!!env.DB,history:!!env.DB?"enabled":"requires Cloudflare D1 binding named DB",refresh:"30-minute scheduled discovery"},200,headers);
      if (url.pathname === "/api/games") {
        const q=(url.searchParams.get("search")||"").trim().slice(0,80);
        if (!q) return json({success:true,games:[],message:"Enter a game name."},200,headers);
        // Indexed local search: exact title wins; otherwise return every substring match.
        if(env.DB) {
          await ensureSocialTable(env.DB);
          if(q.length<3) {
            const started=Date.now();
            const shortResult=await env.DB.prepare(`SELECT g.universe_id,g.root_place_id AS game_id,g.name,g.creator_name,g.genre,s.discord_url,s.status AS discord_status,
              COALESCE((SELECT playing FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS player_count,
              COALESCE((SELECT visits FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS visits
              FROM games g LEFT JOIN game_social_links s ON s.universe_id=g.universe_id WHERE instr(lower(g.name),lower(?))>0
              ORDER BY CASE WHEN lower(g.name)=lower(?) THEN 0 ELSE 1 END,g.name COLLATE NOCASE LIMIT 200`).bind(q,q).all();
            const shortRows=shortResult.results||[];
            return json({success:true,games:shortRows,count:shortRows.length,cached:true,search_ms:Date.now()-started,message:shortRows.length?"Local catalogue search.":"No matching game in the Scout Nation catalogue yet."},200,headers);
          }
          const started=Date.now();
          await ensureNameIndex(env.DB);
          const grams=uniqueGrams(q.toLowerCase()), marks=grams.map(()=>"?").join(",");
          const matchSql=grams.length===1
            ? "SELECT universe_id FROM game_name_grams WHERE gram=?"
            : "SELECT universe_id FROM game_name_grams WHERE gram IN ("+marks+") GROUP BY universe_id HAVING COUNT(DISTINCT gram)=?";
          const matchArgs=grams.length===1?grams:[...grams,grams.length];
          const sql=`WITH exact AS (SELECT universe_id FROM games WHERE lower(name)=lower(?) LIMIT 1),
            matched AS (${matchSql})
            SELECT g.universe_id,g.root_place_id AS game_id,g.name,g.creator_name,g.genre,s.discord_url,s.status AS discord_status,
              COALESCE((SELECT playing FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS player_count,
              COALESCE((SELECT visits FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS visits
            FROM games g LEFT JOIN game_social_links s ON s.universe_id=g.universe_id
            WHERE g.universe_id IN (SELECT universe_id FROM exact)
               OR (NOT EXISTS (SELECT 1 FROM exact) AND g.universe_id IN (SELECT universe_id FROM matched) AND instr(lower(g.name),lower(?))>0)
            ORDER BY CASE WHEN lower(g.name)=lower(?) THEN 0 ELSE 1 END,g.name COLLATE NOCASE
            LIMIT 200`;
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
          const cached=await env.DB.prepare("SELECT g.universe_id,g.root_place_id AS game_id,g.name,g.creator_name,g.genre,s.discord_url,s.status AS discord_status,COALESCE((SELECT playing FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS player_count,COALESCE((SELECT visits FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS visits,COALESCE((SELECT favorites FROM snapshots p WHERE p.universe_id=g.universe_id ORDER BY captured_at DESC,id DESC LIMIT 1),0) AS favorites FROM games g LEFT JOIN game_social_links s ON s.universe_id=g.universe_id ORDER BY player_count DESC LIMIT 200").all();
          if(cached.results?.length) return json({success:true,games:cached.results,count:cached.results.length,cached:true,source:"Scout Nation stored Roblox snapshots",message:"Showing saved games instantly. Data refreshes every 30 minutes."},200,headers);
        }
        const games=await discover();
        const unique=dedupe(games).slice(0,SEARCH_LIMIT);
        if(env.DB) await saveSnapshots(env.DB,unique);
        return json({success:true,games:unique,count:unique.length,source:"Roblox Explore charts",message:"Initial discovery completed."},200,headers);
      }
      if (url.pathname === "/api/discord-test") {
        const id=(url.searchParams.get("universeId")||"").replace(/\\D/g,"");
        if(!id) return json({success:false,error:"A numeric universeId is required."},400,headers);
        const result=await checkDiscordUniverse(id);
        if(env.DB) {
          await ensureSocialTable(env.DB);
          await env.DB.prepare("INSERT INTO game_social_links(universe_id,discord_url,status,checked_at) VALUES(?,?,?,datetime('now')) ON CONFLICT(universe_id) DO UPDATE SET discord_url=excluded.discord_url,status=excluded.status,checked_at=excluded.checked_at")
            .bind(id,result.discord_url,result.status).run();
        }
        return json({success:true,universe_id:id,...result,source:"Cloudflare Worker direct request (no Roblox account cookie)"},200,headers);
      }
      if (url.pathname === "/api/history") {
        const id=(url.searchParams.get("universeId")||"").replace(/\D/g,"");
        if(!id) return json({error:"A numeric universeId is required."},400,headers);
        if(!env.DB) return json({success:false,history:[],message:"Historical tracking requires the Cloudflare D1 database binding named DB."},200,headers);
        const rows=await env.DB.prepare("SELECT captured_at, playing, visits, favorites FROM snapshots WHERE universe_id=? ORDER BY captured_at DESC LIMIT 500").bind(id).all();
        return json({success:true,history:rows.results||[]},200,headers);
      }
      if (url.pathname === "/api/rising") {
        if(!env.DB) return json({success:false,games:[],message:"Rising-game rankings need D1 snapshots. Current CCU rankings remain available."},200,headers);
        const rows=await env.DB.prepare(`WITH first_last AS (
          SELECT universe_id, MIN(captured_at) first_at, MAX(captured_at) last_at FROM snapshots
          WHERE captured_at >= datetime('now','-24 hours') GROUP BY universe_id HAVING COUNT(*) >= 2
        )
        SELECT g.universe_id,g.name,g.root_place_id,g.creator_name,g.genre,
          a.playing AS old_players,b.playing AS player_count,
          CASE WHEN a.playing=0 THEN 0 ELSE ROUND((b.playing-a.playing)*100.0/a.playing,1) END AS growth_percent,
          b.visits
        FROM first_last f JOIN snapshots a ON a.universe_id=f.universe_id AND a.captured_at=f.first_at
        JOIN snapshots b ON b.universe_id=f.universe_id AND b.captured_at=f.last_at
        JOIN games g ON g.universe_id=f.universe_id
        ORDER BY growth_percent DESC LIMIT 100`).all();
        return json({success:true,games:rows.results||[]},200,headers);
      }
      return json({error:"Route not found."},404,headers);
    } catch(error) {
      return json({error:"Roblox monitor request failed.",detail:String(error?.message||error)},502,headers);
    }
  },
  async scheduled(event,env,ctx) {
    ctx.waitUntil((async()=>{
      const games=await discover();
      const unique=dedupe(games);
      if(env.DB) {
        await ensureSocialTable(env.DB);
        await saveSnapshots(env.DB,unique);
        await backfillNameIndex(env.DB,50);
        await env.DB.prepare("INSERT INTO monitor_runs(run_at, games_seen) VALUES(datetime('now'), ?)").bind(unique.length).run();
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
  const d=await roblox(u);const items=collectCandidates(d);
  return {items,next:d.nextPageToken||null};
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
  const session=crypto.randomUUID(), ids=[];
  // Chart discovery is best-effort: if Roblox changes this endpoint, keyword search still works.
  try {
    const u=new URL(EXPLORE_API);u.searchParams.set("sessionId",session);u.searchParams.set("device","computer");u.searchParams.set("country","all");
    const sorts=await roblox(u);
    const list=Array.isArray(sorts.sorts)?sorts.sorts:Array.isArray(sorts)?sorts:[];
    const chartJobs=list.slice(0,6).map(async s=>{
      const id=s.sortId||s.id;if(!id)return [];
      const p=new URL(SORT_CONTENT_API);p.searchParams.set("sessionId",session);p.searchParams.set("sortId",id);
      try{return collectCandidates(await roblox(p));}catch{return [];}
    });
    const chartResults=await Promise.all(chartJobs);
    for(const group of chartResults)ids.push(...group);
  } catch (e) {
    // Continue with keyword discovery below.
  }
  const terms=DISCOVERY_TERMS;
  const searchResults=await Promise.all(terms.map(async term=>{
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
    const discord=links.find(x=>/discord\.gg|discord\.com/i.test(String(x.url||"")));
    const socialKnown=Array.isArray(g.socialLinks);
    return {game_id:String(g.rootPlaceId||""),universe_id:String(g.id),name:g.name||"Unknown experience",creator_name:g.creator?.name||"Unknown creator",creator_id:g.creator?.id||null,creator_type:g.creator?.type||null,player_count:Number(g.playing)||0,visits:Number(g.visits)||0,favorites:Number(g.favoritedCount)||0,max_players:Number(g.maxPlayers)||0,genre:g.genre||g.genre_l1||"Unknown",created:g.created||null,updated:g.updated||null,discord_url:discord?.url||null,discord_status:discord?"available":socialKnown?"unavailable":"unverified",discord_verified:!!discord||socialKnown,source:"Roblox public APIs"};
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
      // Use social links already included in metadata only when Roblox explicitly returned the field.
      if(Array.isArray(g.socialLinks)) {
        const found=g.socialLinks.find(isDiscordLink);
        g.discord_url=found?.url||null;
        g.discord_status=found?"available":"unavailable";
        g.discord_verified=true;
        continue;
      }
      const result=await checkDiscordUniverse(g.universe_id);
      g.discord_url=result.discord_url;
      g.discord_status=result.status;
      g.discord_verified=result.status!=="unverified";
      if(result.status==="unverified") g.discord_check_error=result.reason;
    }
  });
  await Promise.all(workers);
}
async function ensureSocialTable(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS game_social_links(universe_id TEXT PRIMARY KEY,discord_url TEXT,status TEXT NOT NULL DEFAULT 'unverified',player_count INTEGER NOT NULL DEFAULT 0,visits INTEGER NOT NULL DEFAULT 0,favorites INTEGER NOT NULL DEFAULT 0,checked_at TEXT)").run();
}
function dedupe(items){const m=new Map();for(const x of items){const id=String(x.universeId??x.universe_id??x.id??x.universe_id??"");if(id&&!m.has(id))m.set(id,x)}return [...m.values()]}
function uniqueGrams(value){
  if(value.length<3)return [];
  const out=new Set();
  for(let i=0;i<=value.length-3;i++)out.add(value.slice(i,i+3));
  return [...out];
}
async function ensureNameIndex(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS game_name_grams(gram TEXT NOT NULL,universe_id TEXT NOT NULL,PRIMARY KEY(gram,universe_id))").run();
  // The composite primary key already indexes (gram, universe_id); this old index duplicated every index write.
  await db.prepare("DROP INDEX IF EXISTS idx_game_name_grams_gram").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_games_name_lower ON games(lower(name))").run();
}
async function saveNameGrams(db,universeId,name){
  const value=String(name||"").toLowerCase(),grams=new Set();
  // Search terms shorter than three characters use a direct name scan, so only trigrams are needed here.
  if(value.length<3)return;
  for(let i=0;i<=value.length-3;i++)grams.add(value.slice(i,i+3));
  if(grams.size)await db.batch([...grams].map(gram=>db.prepare("INSERT OR IGNORE INTO game_name_grams(gram,universe_id) VALUES(?,?)").bind(gram,universeId)));
}
async function backfillNameIndex(db,limit=50){
  const rows=await db.prepare("SELECT g.universe_id,g.name FROM games g WHERE NOT EXISTS (SELECT 1 FROM game_name_grams x WHERE x.universe_id=g.universe_id) LIMIT ?").bind(limit).all();
  for(const row of rows.results||[])await saveNameGrams(db,row.universe_id,row.name);
}
async function saveSnapshots(db,games){
  await ensureSocialTable(db);
  await ensureNameIndex(db);
  const now=new Date().toISOString().replace("T"," ").replace("Z","");
  for(const g of games){
    await db.prepare("INSERT INTO games(universe_id,root_place_id,name,creator_name,genre,last_seen) VALUES(?,?,?,?,?,?) ON CONFLICT(universe_id) DO UPDATE SET root_place_id=excluded.root_place_id,name=excluded.name,creator_name=excluded.creator_name,genre=excluded.genre,last_seen=excluded.last_seen WHERE games.root_place_id IS NOT excluded.root_place_id OR games.name IS NOT excluded.name OR games.creator_name IS NOT excluded.creator_name OR games.genre IS NOT excluded.genre OR games.last_seen<=datetime('now','-6 hours')")
      .bind(g.universe_id,g.game_id,g.name,g.creator_name,g.genre,now).run();
    await saveNameGrams(db,g.universe_id,g.name);
    await db.prepare("INSERT INTO snapshots(universe_id,captured_at,playing,visits,favorites) VALUES(?,?,?,?,?)")
      .bind(g.universe_id,now,g.player_count,g.visits,g.favorites).run();
    await db.prepare("INSERT INTO game_social_links(universe_id,discord_url,status,player_count,visits,favorites,checked_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(universe_id) DO UPDATE SET discord_url=excluded.discord_url,status=excluded.status,checked_at=excluded.checked_at WHERE excluded.status!='unverified' AND (game_social_links.discord_url IS NOT excluded.discord_url OR game_social_links.status IS NOT excluded.status)")
      .bind(g.universe_id,g.discord_url||null,g.discord_status||"unverified",g.player_count,g.visits,g.favorites,now).run();
  }
}
function json(data,status,headers){return new Response(JSON.stringify(data),{status,headers})}


// Roblox OAuth account connection. Secrets are Cloudflare Worker secrets:
// OAUTH_CLIENT_ID, OAUTH_CLIENT_SECRET, OAUTH_SESSION_SECRET.
const OAUTH_REDIRECT_URI = "https://scout-nation.itsurgogi.workers.dev/oauth/callback";
const OAUTH_AUTHORIZE = "https://apis.roblox.com/oauth/v1/authorize";
const OAUTH_TOKEN = "https://apis.roblox.com/oauth/v1/token";
const OAUTH_USERINFO = "https://apis.roblox.com/oauth/v1/userinfo";
const OAUTH_COOKIE = "sn_roblox_session";
function b64url(bytes) {
  let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g,"").replace(/\\+/g,"-").replace(/\\//g,"_");
}
function randomToken(n=32) { const b=new Uint8Array(n); crypto.getRandomValues(b); return b64url(b); }
async function sha256url(value) { return b64url(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))); }
async function signValue(value, secret) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return b64url(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}
async function verifyValue(value, signature, secret) {
  if(!secret||!signature)return false;
  const expected=await signValue(value,secret);
  if(expected.length!==signature.length)return false;
  let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^signature.charCodeAt(i);
  return diff===0;
}
function signedCookie(payload, signature) { return payload+"."+signature; }
async function startRobloxOAuth(request,env) {
  if(!env.OAUTH_CLIENT_ID||!env.OAUTH_SESSION_SECRET) return new Response("Roblox OAuth is not configured yet. Add OAUTH_CLIENT_ID and OAUTH_SESSION_SECRET in Cloudflare Worker secrets.",{status:503});
  const state=randomToken(32),verifier=randomToken(48),nonce=randomToken(24),challenge=await sha256url(verifier);
  const payload=b64url(new TextEncoder().encode(JSON.stringify({state,verifier,nonce,created:Date.now()})));
  const signature=await signValue(payload,env.OAUTH_SESSION_SECRET);
  const auth=new URL(OAUTH_AUTHORIZE);
  auth.searchParams.set("client_id",env.OAUTH_CLIENT_ID);
  auth.searchParams.set("redirect_uri",OAUTH_REDIRECT_URI);
  auth.searchParams.set("scope","openid profile");
  auth.searchParams.set("response_type","code");
  auth.searchParams.set("state",state);
  auth.searchParams.set("nonce",nonce);
  auth.searchParams.set("code_challenge",challenge);
  auth.searchParams.set("code_challenge_method","S256");
  return new Response(null,{status:302,headers:{Location:auth.toString(),"Set-Cookie":"sn_oauth_state="+signedCookie(payload,signature)+"; Path=/oauth/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600","Cache-Control":"no-store"}});
}
async function finishRobloxOAuth(request,env) {
  const url=new URL(request.url),cookies=request.headers.get("Cookie")||"",match=cookies.match(/(?:^|;\\s*)sn_oauth_state=([^;]+)/);
  const fail=(message,status=400)=>new Response("<!doctype html><meta name='viewport' content='width=device-width'><title>Scout Nation</title><h2>Roblox connection not completed</h2><p>"+escapeHtml(message)+"</p><p><a href='/'>Return to Scout Nation</a></p>",{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"sn_oauth_state=; Path=/oauth/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0"}});
  if(url.searchParams.has("error"))return fail("Roblox authorization was cancelled or denied.");
  if(!match||!env.OAUTH_SESSION_SECRET||!env.OAUTH_CLIENT_ID||!env.OAUTH_CLIENT_SECRET)return fail("The login session expired or OAuth is not configured.");
  const [payload,signature]=match.split(".");
  if(!await verifyValue(payload,signature,env.OAUTH_SESSION_SECRET))return fail("The login session could not be verified.");
  let saved;try{saved=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-payload.length%4)%4)),x=>x.charCodeAt(0))))}catch{return fail("Invalid login session.");}
  if(Date.now()-saved.created>600000||url.searchParams.get("state")!==saved.state)return fail("The login request expired or did not match. Please try again.");
  const code=url.searchParams.get("code");if(!code)return fail("Roblox did not return an authorization code.");
  const body=new URLSearchParams({grant_type:"authorization_code",code,client_id:env.OAUTH_CLIENT_ID,client_secret:env.OAUTH_CLIENT_SECRET,redirect_uri:OAUTH_REDIRECT_URI,code_verifier:saved.verifier});
  const tokenRes=await fetch(OAUTH_TOKEN,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body});
  if(!tokenRes.ok)return fail("Roblox token exchange failed (HTTP "+tokenRes.status+").",502);
  const token=await tokenRes.json();
  const userRes=await fetch(OAUTH_USERINFO,{headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"}});
  if(!userRes.ok)return fail("Roblox account information could not be verified.",502);
  const user=await userRes.json();
  if(!user.sub)return fail("Roblox did not provide a verified account ID.",502);
  if(env.DB){
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS roblox_oauth_accounts(user_id TEXT PRIMARY KEY,username TEXT,display_name TEXT,profile_url TEXT,avatar_url TEXT,connected_at TEXT NOT NULL)").run();
    await env.DB.prepare("INSERT INTO roblox_oauth_accounts(user_id,username,display_name,profile_url,avatar_url,connected_at) VALUES(?,?,?,?,?,datetime('now')) ON CONFLICT(user_id) DO UPDATE SET username=excluded.username,display_name=excluded.display_name,profile_url=excluded.profile_url,avatar_url=excluded.avatar_url,connected_at=excluded.connected_at")
      .bind(String(user.sub),user.preferred_username||"",user.name||user.nickname||"",user.profile||"",user.picture||"").run();
  }
  const sessionPayload=b64url(new TextEncoder().encode(JSON.stringify({sub:String(user.sub),username:user.preferred_username||"",name:user.name||user.nickname||"",profile:user.profile||"",picture:user.picture||"",exp:Date.now()+604800000})));
  const sessionSig=await signValue(sessionPayload,env.OAUTH_SESSION_SECRET);
  return new Response("<!doctype html><meta name='viewport' content='width=device-width'><title>Scout Nation</title><h2>Roblox account connected</h2><p>Connected as <b>"+escapeHtml(user.preferred_username||user.name||String(user.sub))+"</b>.</p><p>This verifies your account identity only. It does not grant access to other games' Discord links.</p><p><a href='/'>Return to Scout Nation</a></p>",{status:200,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"sn_oauth_state=; Path=/oauth/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0, "+OAUTH_COOKIE+"="+signedCookie(sessionPayload,sessionSig)+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800"}});
}
async function currentRobloxUser(request,env){
  const cookie=request.headers.get("Cookie")||"",m=cookie.split(";").map(x=>x.trim()).find(x=>x.startsWith(OAUTH_COOKIE+"="));
  if(!m||!env.OAUTH_SESSION_SECRET)return json({connected:false},200,{"Content-Type":"application/json","Cache-Control":"no-store"});
  const [payload,sig]=m.slice(OAUTH_COOKIE.length+1).split(".");
  if(!await verifyValue(payload,sig,env.OAUTH_SESSION_SECRET))return json({connected:false},200,{"Content-Type":"application/json","Cache-Control":"no-store"});
  try{const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-payload.length%4)%4)),x=>x.charCodeAt(0))));if(data.exp<Date.now())return json({connected:false},200,{"Content-Type":"application/json","Cache-Control":"no-store"});return json({connected:true,user:{id:data.sub,username:data.username,display_name:data.name,profile:data.profile,avatar:data.picture}},200,{"Content-Type":"application/json","Cache-Control":"no-store"});}catch{return json({connected:false},200,{"Content-Type":"application/json","Cache-Control":"no-store"});}
}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function policyPage(kind){
  const privacy=kind==="privacy",title=privacy?"Privacy Policy":"Terms of Service",body=privacy
    ?"<p>Scout Nation uses Roblox OAuth to verify the Roblox account you choose to connect. We request only the openid and profile scopes for account identity and basic public profile details.</p><p>We store your Roblox user ID, username, display name, profile URL, avatar URL and connection timestamp to remember the linked account. We do not ask for or store your Roblox password or browser security cookie.</p><p>OAuth identity linking does not grant access to private game analytics or other games' social links. You can disconnect by clearing the Scout Nation session and asking us to remove the linked account record.</p><p>Scout Nation uses Cloudflare infrastructure to host the website and database. Do not connect an account unless you trust this service.</p>"
    :"<p>Scout Nation is an independent Roblox game discovery and monitoring tool. Roblox account connection is optional and is used to identify the account you authorize.</p><p>You must only connect an account you control. Do not share passwords, security cookies or authentication codes. Do not misuse the service, interfere with its operation, or attempt unauthorized access.</p><p>Game information is collected from publicly accessible sources and may be incomplete, delayed or inaccurate. Scout Nation does not guarantee availability or accuracy.</p><p>Roblox is a trademark of Roblox Corporation. Scout Nation is independent and is not endorsed by Roblox.</p>";
  return new Response("<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>"+title+" · Scout Nation</title><body style='max-width:760px;margin:40px auto;padding:0 20px;font:16px/1.7 Arial,sans-serif;background:#080e1d;color:#eef4ff'><h1>"+title+"</h1>"+body+"<p><a style='color:#91a9ff' href='/'>Back to Scout Nation</a></p></body></html>",{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"public, max-age=3600"}});
}
