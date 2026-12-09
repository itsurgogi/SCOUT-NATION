"use strict";
const API_URL="/api/games", WATCHLIST_KEY="scout_nation_watchlist", THEME_KEY="scout_nation_theme", MAX_WATCHLIST=5;
let allGames=[], nextPage=null, showingWatchlist=false, discordFilter="all", appliedFilters={minCcu:"",maxCcu:"",minVisits:"",maxVisits:""}, currentTheme=localStorage.getItem(THEME_KEY)||"original", previousTheme=currentTheme, previewTheme=currentTheme, searchTimer=null;
const $=id=>document.getElementById(id);
const els={search:$("search"),sort:$("sort"),gameList:$("gameList"),gameCount:$("gameCount"),totalGames:$("totalGames"),totalPlayers:$("totalPlayers"),lastUpdated:$("lastUpdated"),watchlistButton:$("watchlistButton"),watchlistCount:$("watchlistCount"),listTitle:$("listTitle"),notice:$("notice"),loadMore:$("loadMore"),pageInfo:$("pageInfo"),filterMessage:$("filterMessage")};
function number(v){const n=Number(v);return Number.isFinite(n)?n:0}
function fmt(v){return number(v).toLocaleString("en-US")}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function gameId(g){return String(g.game_id??g.id??g.universe_id??"")}
function gameName(g){return g.name||g.title||"Unknown experience"}
function getWatchlist(){try{const x=JSON.parse(localStorage.getItem(WATCHLIST_KEY)||"[]");return Array.isArray(x)?x.slice(0,MAX_WATCHLIST).map(String):[]}catch{return []}}
function saveWatchlist(x){localStorage.setItem(WATCHLIST_KEY,JSON.stringify(x.slice(0,MAX_WATCHLIST)));updateWatchlistButton()}
function updateWatchlistButton(){const n=getWatchlist().length;els.watchlistCount.textContent=n+"/5";els.watchlistButton.classList.toggle("watching",showingWatchlist)}
function setTheme(name){document.body.dataset.theme=name;document.querySelectorAll("[data-theme-choice]").forEach(b=>b.classList.toggle("selected",b.dataset.themeChoice===name))}
function openSettings(){previousTheme=currentTheme;previewTheme=currentTheme;setTheme(previewTheme);$("settingsDialog").showModal()}
function closeSettings(restore){if(restore){previewTheme=previousTheme;setTheme(previousTheme)}$("settingsDialog").close()}
$("settingsButton").addEventListener("click",openSettings);
$("themeGrid").addEventListener("click",e=>{const b=e.target.closest("[data-theme-choice]");if(!b)return;previewTheme=b.dataset.themeChoice;setTheme(previewTheme)});
$("cancelTheme").addEventListener("click",()=>closeSettings(true));
$("applyTheme").addEventListener("click",()=>{currentTheme=previewTheme;localStorage.setItem(THEME_KEY,currentTheme);closeSettings(false)});
$("settingsDialog").addEventListener("click",e=>{if(e.target===$("settingsDialog"))closeSettings(true)});
setTheme(currentTheme);
function discordStatus(g){const s=String(g.discord_status||"").toLowerCase();if(s==="available"||s==="with")return"available";if(s==="unavailable"||s==="without")return"unavailable";return"unverified"}
function matchesFilters(g){const ccu=number(g.player_count??g.playing),visits=number(g.visits);const f=appliedFilters;return(!f.minCcu||ccu>=number(f.minCcu))&&(!f.maxCcu||ccu<=number(f.maxCcu))&&(!f.minVisits||visits>=number(f.minVisits))&&(!f.maxVisits||visits<=number(f.maxVisits))}
function filteredGames(){const genre=$("genreFilter").value;const q=(els.search.value||"").trim().toLowerCase(),saved=getWatchlist();let list=allGames.filter(g=>{const hay=[gameName(g),g.creator_name,g.creator,g.game_id,g.universe_id].join(" ").toLowerCase();const gameGenre=String(g.genre||"").toLowerCase();const genreMatch=genre==="all"||(genre==="other"?!gameGenre.includes("adventure")&&!gameGenre.includes("roleplay")&&!gameGenre.includes("simulation")&&!gameGenre.includes("horror")&&!gameGenre.includes("obby")&&!gameGenre.includes("tycoon"):gameGenre.includes(genre));return hay.includes(q)&&genreMatch&&(!showingWatchlist||saved.includes(gameId(g)))&&matchesFilters(g)&&(discordFilter==="all"||discordStatus(g)===(discordFilter==="with"?"available":discordFilter==="without"?"unavailable":"unverified"))});const sort=els.sort.value;list.sort((a,b)=>sort==="visits"?number(b.visits)-number(a.visits):sort==="name"?gameName(a).localeCompare(gameName(b)):sort==="rising"?number(b.player_count)-number(a.player_count):number(b.player_count)-number(a.player_count));return list}
function render(){const list=filteredGames(),saved=getWatchlist();els.gameCount.textContent=list.length+" results";els.listTitle.textContent=showingWatchlist?"My Watchlist":"Discovered games";updateWatchlistButton();if(!list.length){els.gameList.innerHTML='<div class="empty-state"><span class="empty-symbol">◎</span><strong>No matching games</strong><p>Try changing your search or performance filters.</p></div>';return}els.gameList.innerHTML=list.map(g=>{const id=gameId(g),ds=discordStatus(g),label=ds==="available"?"With Discord":ds==="unavailable"?"Without Discord":"Unverified";return '<article class="game-row"><div><a class="game-title" href="https://www.roblox.com/games/'+encodeURIComponent(id)+'" target="_blank" rel="noopener">'+esc(gameName(g))+'</a><span class="game-meta">'+esc(g.creator_name||g.creator||"Creator unavailable")+' · ID '+esc(id)+'</span></div><span class="game-number">'+fmt(g.player_count??g.playing)+'</span><span class="game-number">'+fmt(g.visits)+'</span><span class="discord-'+ds+'">'+label+'</span><button class="save-button '+(saved.includes(id)?"saved":"")+'" data-watch="'+esc(id)+'">'+(saved.includes(id)?"Saved":"☆ Save")+'</button></article>'}).join("")}
function updateStats(){els.totalGames.textContent=fmt(allGames.length);els.gamesSub.textContent="Current result set";els.totalPlayers.textContent=fmt(allGames.reduce((s,g)=>s+number(g.player_count??g.playing),0));els.lastUpdated.textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});$("syncState").textContent="Data source response"}
async function loadGames({append=false}={}){if(!append){els.notice.textContent="Connecting to Roblox discovery…";allGames=[];nextPage=null}const q=els.search.value.trim();const params=new URLSearchParams();if(q)params.set("search",q);if(append&&nextPage)params.set("cursor",nextPage);try{const res=await fetch(API_URL+"?"+params.toString(),{headers:{Accept:"application/json"}});const data=await res.json();if(!res.ok)throw new Error(data.error||"Request failed ("+res.status+")");const rows=Array.isArray(data.games)?data.games:[];allGames=append?allGames.concat(rows):rows;nextPage=data.nextPageCursor||null;updateStats();render();els.notice.textContent=data.message||("Loaded "+rows.length+" games from Roblox public discovery.");els.loadMore.hidden=!nextPage;els.pageInfo.textContent=nextPage?"More results may be available":(allGames.length?"End of returned results":"");}catch(err){console.error(err);els.notice.textContent="Roblox data could not be loaded: "+err.message;els.gameList.innerHTML='<div class="empty-state"><span class="empty-symbol">!</span><strong>Data source unavailable</strong><p>Roblox discovery may be temporarily unavailable. Please retry shortly.</p></div>';els.loadMore.hidden=true}}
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
updateWatchlistButton();loadGames();setInterval(()=>{if(els.search.value.trim())loadGames()},30*60*1000);

/* Low-memory theme particles: small pool, capped DPR/FPS, paused off-screen. */
(()=>{
 const canvas=document.getElementById("idleParticles");
 if(!canvas)return;
 const ctx=canvas.getContext("2d",{alpha:true});
 const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
 if(reduced||!ctx)return;
 const LOW_RAM=!!(navigator.deviceMemory&&navigator.deviceMemory<=4)||((navigator.hardwareConcurrency||8)<=4);
 const COUNT=LOW_RAM?7:12, DPR=Math.min(devicePixelRatio||1,LOW_RAM?1:1.25), FRAME_MS=LOW_RAM?66:50;
 let w=0,h=0,items=[],timer=0,frame=0,last=0,active=false,visible=!document.hidden;
 const palette={original:"#087cff",flame:"#ff7138",pookie:"#f3a5c5",purple:"#c29aff",neon:"#72ff83",cyan:"#65eaff",black:"#eeeeee",white:"#526b91"};
 const rand=(a,b)=>a+Math.random()*(b-a);
 function resize(){w=innerWidth;h=innerHeight;canvas.width=Math.round(w*DPR);canvas.height=Math.round(h*DPR);ctx.setTransform(DPR,0,0,DPR,0,0)}
 function make(){const t=document.body.dataset.theme||"original";items=Array.from({length:COUNT},()=>({x:rand(0,w),y:rand(0,h),s:rand(5,12),vx:rand(-.18,.18),vy:rand(-.25,.12),a:rand(.35,.8),r:rand(0,6.28),spin:rand(-.012,.012),phase:rand(0,6.28),life:rand(0,1),t}));}
 function pathPetal(p){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.r);ctx.beginPath();ctx.moveTo(0,-p.s);ctx.bezierCurveTo(p.s*.9,-p.s*.65,p.s*.8,p.s*.65,0,p.s);ctx.bezierCurveTo(-p.s*.8,p.s*.65,-p.s*.9,-p.s*.65,0,-p.s);ctx.fill();ctx.restore()}
 function cube(p){const s=p.s*.65,x=p.x,y=p.y;ctx.beginPath();ctx.moveTo(x,y-s);ctx.lineTo(x+s,y-s*.45);ctx.lineTo(x,y+s*.1);ctx.lineTo(x-s,y-s*.45);ctx.closePath();ctx.stroke();ctx.beginPath();ctx.moveTo(x-s,y-s*.45);ctx.lineTo(x-s,y+s*.65);ctx.lineTo(x,y+s*1.2);ctx.lineTo(x+s,y+s*.65);ctx.lineTo(x+s,y-s*.45);ctx.moveTo(x,y+s*.1);ctx.lineTo(x,y+s*1.2);ctx.stroke()}
 function drawParticle(p,now){const t=p.t,c=palette[t];ctx.globalAlpha=p.a;ctx.strokeStyle=c;ctx.fillStyle=c;ctx.lineWidth=1.5;
  if(t==="pookie"){pathPetal(p)}
  else if(t==="black"){ctx.beginPath();ctx.ellipse(p.x,p.y,p.s*1.15,p.s*.58,p.r,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.ellipse(p.x,p.y,p.s*.48,p.s*.25,p.r,0,Math.PI*2);ctx.stroke();for(let i=0;i<3;i++){const a=p.r+i*2.09;ctx.beginPath();ctx.moveTo(p.x+Math.cos(a)*p.s*.5,p.y+Math.sin(a)*p.s*.25);ctx.lineTo(p.x+Math.cos(a)*p.s,p.y+Math.sin(a)*p.s*.5);ctx.stroke()}}
  else if(t==="white"){cube(p)}
  else if(t==="neon"){ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(p.x,p.y-p.s*1.8);ctx.lineTo(p.x+p.s*.18,p.y+p.s*1.8);ctx.stroke()}
  else if(t==="cyan"){ctx.beginPath();ctx.moveTo(p.x-p.s,p.y-p.s);ctx.lineTo(p.x+p.s*.1,p.y-p.s*.15);ctx.lineTo(p.x-p.s*.25,p.y+p.s*.15);ctx.lineTo(p.x+p.s,p.y+p.s);ctx.stroke()}
  else if(t==="flame"){ctx.beginPath();ctx.moveTo(p.x,p.y+p.s);ctx.quadraticCurveTo(p.x-p.s,p.y,p.x,p.y-p.s*1.5);ctx.quadraticCurveTo(p.x+p.s,p.y,p.x,p.y+p.s);ctx.fill()}
  else {ctx.beginPath();ctx.arc(p.x,p.y,p.s,0,Math.PI*2);ctx.stroke();ctx.font="bold "+Math.max(8,p.s*1.2)+"px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText("SN",p.x,p.y)}
  ctx.globalAlpha=1;
 }
 function tick(now){if(!active||!visible)return;if(now-last<FRAME_MS){frame=requestAnimationFrame(tick);return}last=now;ctx.clearRect(0,0,w,h);for(const p of items){p.x+=p.vx;p.y+=p.vy;p.r+=p.spin;if(p.y<-24){p.y=h+20;p.x=rand(0,w)}if(p.x<-25)p.x=w+20;if(p.x>w+25)p.x=-20;
   if(p.t==="flame"||p.t==="cyan")p.a=.25+.55*(.5+.5*Math.sin(now*.004+p.phase));drawParticle(p,now)}
  frame=requestAnimationFrame(tick)}
 function show(){if(active||!visible)return;active=true;make();document.body.classList.add("idle-particles");last=0;frame=requestAnimationFrame(tick)}
 function hide(){active=false;cancelAnimationFrame(frame);document.body.classList.remove("idle-particles");ctx.clearRect(0,0,w,h)}
 function reset(){hide();clearTimeout(timer);timer=setTimeout(show,45000)}
 ["pointerdown","pointermove","keydown","scroll","touchstart","click"].forEach(e=>addEventListener(e,reset,{passive:true}));
 document.addEventListener("visibilitychange",()=>{visible=!document.hidden;if(!visible)hide();else reset()});
 addEventListener("resize",()=>{resize();if(active)make()},{passive:true});
 new MutationObserver(()=>{if(active)make()}).observe(document.body,{attributes:true,attributeFilter:["data-theme"]});
 resize();reset();
})();
