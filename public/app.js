"use strict";
const API_URL="/api/games", WATCHLIST_KEY="scout_nation_watchlist", THEME_KEY="scout_nation_theme", LOW_RAM_KEY="scout_nation_low_ram", MAX_WATCHLIST=5;
let allGames=[], nextPage=null, showingWatchlist=false, discordFilter="all", appliedFilters={minCcu:"",maxCcu:"",minVisits:"",maxVisits:""}, currentTheme=localStorage.getItem(THEME_KEY)||"original", previousTheme=currentTheme, previewTheme=currentTheme, searchTimer=null, lowRam=localStorage.getItem(LOW_RAM_KEY)==="true";
const $=id=>document.getElementById(id);
const els={search:$("search"),sort:$("sort"),gameList:$("gameList"),gameCount:$("gameCount"),totalGames:$("totalGames"),totalPlayers:$("totalPlayers"),lastUpdated:$("lastUpdated"),gamesSub:$("gamesSub"),watchlistButton:$("watchlistButton"),watchlistCount:$("watchlistCount"),listTitle:$("listTitle"),notice:$("notice"),loadMore:$("loadMore"),pageInfo:$("pageInfo"),filterMessage:$("filterMessage")};
function number(v){const n=Number(v);return Number.isFinite(n)?n:0}
function fmt(v){return number(v).toLocaleString("en-US")}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function gameId(g){return String(g.game_id??g.id??g.universe_id??"")}
function gameName(g){return g.name||g.title||"Unknown experience"}
function getWatchlist(){try{const x=JSON.parse(localStorage.getItem(WATCHLIST_KEY)||"[]");return Array.isArray(x)?x.slice(0,MAX_WATCHLIST).map(String):[]}catch{return []}}
function saveWatchlist(x){localStorage.setItem(WATCHLIST_KEY,JSON.stringify(x.slice(0,MAX_WATCHLIST)));updateWatchlistButton()}
function updateWatchlistButton(){const n=getWatchlist().length;els.watchlistCount.textContent=n+"/5";els.watchlistButton.classList.toggle("watching",showingWatchlist)}
function setTheme(name){if(lowRam&&!["original","black"].includes(name))name="original";document.body.dataset.theme=name;document.querySelectorAll("[data-theme-choice]").forEach(b=>{b.classList.toggle("selected",b.dataset.themeChoice===name);b.hidden=lowRam&&!["original","black"].includes(b.dataset.themeChoice)})}
function setLowRam(enabled){lowRam=!!enabled;localStorage.setItem(LOW_RAM_KEY,String(lowRam));document.body.classList.toggle("low-ram",lowRam);$("lowRamToggle").checked=lowRam;if(lowRam&&!["original","black"].includes(previewTheme)){previewTheme="original";currentTheme="original";localStorage.setItem(THEME_KEY,currentTheme)}setTheme(previewTheme)}
function openSettings(){previousTheme=currentTheme;previewTheme=currentTheme;setTheme(previewTheme);$("settingsDialog").showModal()}
function closeSettings(restore){if(restore){previewTheme=previousTheme;setTheme(previousTheme)}$("settingsDialog").close()}
$("settingsButton").addEventListener("click",openSettings);
$("themeGrid").addEventListener("click",e=>{const b=e.target.closest("[data-theme-choice]");if(!b)return;previewTheme=b.dataset.themeChoice;setTheme(previewTheme)});
$("cancelTheme").addEventListener("click",()=>closeSettings(true));
$("applyTheme").addEventListener("click",()=>{currentTheme=previewTheme;localStorage.setItem(THEME_KEY,currentTheme);closeSettings(false)});
$("settingsDialog").addEventListener("click",e=>{if(e.target===$("settingsDialog"))closeSettings(true)});
setTheme(currentTheme);
$("lowRamToggle").addEventListener("change",e=>setLowRam(e.target.checked));
setLowRam(lowRam);
function discordStatus(g){const s=String(g.discord_status||"").toLowerCase();if(s==="available"||s==="with")return"available";if(s==="unavailable"||s==="without")return"unavailable";return"unverified"}
function potentialScore(g){
  const ccu=number(g.player_count??g.playing),visits=number(g.visits),favorites=number(g.favorites);
  let score=ccu>=1000?30:ccu>=300?25:ccu>=100?20:ccu>=30?14:ccu>=10?8:3;
  const favoriteRate=visits>0?favorites/visits:0;
  score+=favoriteRate>=.03?25:favoriteRate>=.015?20:favoriteRate>=.007?15:favoriteRate>=.003?10:4;
  const activeRate=visits>0?ccu/visits:0;
  score+=activeRate>=.003?20:activeRate>=.0015?15:activeRate>=.0005?10:4;
  const updated=Date.parse(g.updated||"");
  if(Number.isFinite(updated)){const age=(Date.now()-updated)/86400000;score+=age<=7?15:age<=30?10:age<=90?5:0;}
  const created=Date.parse(g.created||"");
  if(Number.isFinite(created)){const age=(Date.now()-created)/86400000;score+=age<=90?10:age<=365?5:0;}
  return score;
}
function potentialLabel(g){const score=potentialScore(g);return score>=70?"High":score>=45?"Medium":"Low"}
function matchesFilters(g){const ccu=number(g.player_count??g.playing),visits=number(g.visits);const f=appliedFilters;return(!f.minCcu||ccu>=number(f.minCcu))&&(!f.maxCcu||ccu<=number(f.maxCcu))&&(!f.minVisits||visits>=number(f.minVisits))&&(!f.maxVisits||visits<=number(f.maxVisits))}
function filteredGames(){const genre=$("genreFilter").value;const q=(els.search.value||"").trim().toLowerCase(),saved=getWatchlist();let list=allGames.filter(g=>{const hay=[gameName(g),g.creator_name,g.creator,g.game_id,g.universe_id].join(" ").toLowerCase();const gameGenre=String(g.genre||"").toLowerCase();const genreMatch=genre==="all"||(genre==="other"?!gameGenre.includes("adventure")&&!gameGenre.includes("roleplay")&&!gameGenre.includes("simulation")&&!gameGenre.includes("horror")&&!gameGenre.includes("obby")&&!gameGenre.includes("tycoon"):gameGenre.includes(genre));return hay.includes(q)&&genreMatch&&(!showingWatchlist||saved.includes(gameId(g)))&&matchesFilters(g)&&(discordFilter==="all"||discordStatus(g)===(discordFilter==="with"?"available":discordFilter==="without"?"unavailable":"unverified"))});const sort=els.sort.value;list.sort((a,b)=>sort==="visits"?number(b.visits)-number(a.visits):sort==="visits-asc"?number(a.visits)-number(b.visits):sort==="players-asc"?number(a.player_count)-number(b.player_count):sort==="potential"?potentialScore(b)-potentialScore(a):sort==="name"?gameName(a).localeCompare(gameName(b)):number(b.player_count)-number(a.player_count));return list}
function render(){const list=filteredGames(),saved=getWatchlist();els.gameCount.textContent=list.length+" results";els.listTitle.textContent=showingWatchlist?"My Watchlist":"Discovered games";updateWatchlistButton();if(!list.length){els.gameList.innerHTML='<div class="empty-state"><span class="empty-symbol">◎</span><strong>No matching games</strong><p>Try changing your search or performance filters.</p></div>';return}els.gameList.innerHTML=list.map(g=>{const id=gameId(g),ds=discordStatus(g),label=ds==="available"?"With Discord":ds==="unavailable"?"Without Discord":"Unverified";return '<article class="game-row"><div><a class="game-title" href="https://www.roblox.com/games/'+encodeURIComponent(id)+'" target="_blank" rel="noopener">'+esc(gameName(g))+'</a><span class="game-meta">'+esc(g.creator_name||g.creator||"Creator unavailable")+' · ID '+esc(id)+'</span><span class="potential-chip potential-'+potentialLabel(g).toLowerCase()+'" title="Estimate from current CCU, visits, favorites and update recency; not measured growth.">'+potentialLabel(g)+' potential</span></div><span class="game-number">'+fmt(g.player_count??g.playing)+'</span><span class="game-number">'+fmt(g.visits)+'</span><span class="discord-'+ds+'">'+label+'</span><button class="save-button '+(saved.includes(id)?"saved":"")+'" data-watch="'+esc(id)+'">'+(saved.includes(id)?"Saved":"☆ Save")+'</button></article>'}).join("")}
function updateStats(){els.totalGames.textContent=fmt(allGames.length);els.gamesSub.textContent="Current result set";els.totalPlayers.textContent=fmt(allGames.reduce((s,g)=>s+number(g.player_count??g.playing),0));els.lastUpdated.textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});$("syncState").textContent="Data source response"}
async function loadGames({append=false}={}){if(!append){els.notice.textContent="Connecting to Roblox discovery…";allGames=[];nextPage=null}const q=els.search.value.trim();const params=new URLSearchParams();if(q)params.set("search",q);if(append&&nextPage)params.set("cursor",nextPage);try{const endpoint=q?API_URL+"?"+params.toString():"/api/trending";const res=await fetch(endpoint,{headers:{Accept:"application/json"}});const data=await res.json();if(!res.ok)throw new Error(data.error||"Request failed ("+res.status+")");const rows=Array.isArray(data.games)?data.games:[];allGames=append?allGames.concat(rows):rows;nextPage=data.nextPageCursor||null;updateStats();render();els.notice.textContent=data.message||("Loaded "+rows.length+" games from Roblox public discovery.");els.loadMore.hidden=!nextPage;els.pageInfo.textContent=nextPage?"More results may be available":(allGames.length?"End of returned results":"");}catch(err){console.error(err);els.notice.textContent="Roblox data could not be loaded: "+err.message;els.gameList.innerHTML='<div class="empty-state"><span class="empty-symbol">!</span><strong>Data source unavailable</strong><p>Roblox discovery may be temporarily unavailable. Please retry shortly.</p></div>';els.loadMore.hidden=true}}
function applyFilters(){const ids=["minCcu","maxCcu","minVisits","maxVisits"],v={};for(const id of ids){const raw=$(id).value.trim();if(raw&&(!/^\d+$/.test(raw)||Number(raw)<1)){els.filterMessage.textContent="Enter a whole number greater than zero, or leave it blank.";els.filterMessage.classList.add("error");return}v[id]=raw}if(v.minCcu&&v.maxCcu&&number(v.minCcu)>number(v.maxCcu)||v.minVisits&&v.maxVisits&&number(v.minVisits)>number(v.maxVisits)){els.filterMessage.textContent="Minimum values cannot be greater than their maximum.";els.filterMessage.classList.add("error");return}appliedFilters={minCcu:v.minCcu,maxCcu:v.maxCcu,minVisits:v.minVisits,maxVisits:v.maxVisits};els.filterMessage.textContent="Performance filters applied.";els.filterMessage.classList.remove("error");render()}
$("applyFilters").addEventListener("click",applyFilters);
$("resetFilters").addEventListener("click",()=>{["minCcu","maxCcu","minVisits","maxVisits"].forEach(id=>$(id).value="");appliedFilters={minCcu:"",maxCcu:"",minVisits:"",maxVisits:""};els.filterMessage.textContent="Filters reset.";els.filterMessage.classList.remove("error");render()});
$("discordFilters").addEventListener("click",e=>{const b=e.target.closest("[data-discord]");if(!b)return;discordFilter=b.dataset.discord;document.querySelectorAll("[data-discord]").forEach(x=>x.classList.toggle("active",x===b));render()});
els.gameList.addEventListener("click",e=>{const b=e.target.closest("[data-watch]");if(!b)return;const id=b.dataset.watch,list=getWatchlist(),i=list.indexOf(id);if(i>=0)list.splice(i,1);else{if(list.length>=MAX_WATCHLIST){alert("Your watchlist is full. Maximum 5 games.");return}list.push(id)}saveWatchlist(list);render()});
els.watchlistButton.addEventListener("click",()=>{showingWatchlist=!showingWatchlist;els.watchlistButton.querySelector("span").textContent=showingWatchlist?"Show all games":"My Watchlist";render()});
els.search.addEventListener("keydown",e=>{if(e.key==="Enter")loadGames()});
$("searchButton").addEventListener("click",()=>loadGames());
els.search.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadGames(),650)});
els.sort.addEventListener("change",render);
$("genreFilter").addEventListener("change",render);
els.loadMore.addEventListener("click",()=>loadGames({append:true}));
document.addEventListener("keydown",e=>{if(e.key==="/"&&!/input|textarea/i.test(document.activeElement.tagName)){e.preventDefault();els.search.focus()}});
updateWatchlistButton();loadGames();setInterval(()=>{if(document.visibilityState==="visible")loadGames()},30*60*1000);
