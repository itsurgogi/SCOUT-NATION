"use strict";

/* =====================================
   SCOUT NATION - GAME MONITOR
   ===================================== */

const API_URL = "/api/games";
const WATCHLIST_KEY = "scout_nation_watchlist";
const MAX_WATCHLIST = 5;

let allGames = [];
let showingWatchlist = false;
let discordFilter = "all";

/* =====================================
   ELEMENTS
   ===================================== */

const searchInput = document.getElementById("search");
const sortSelect = document.getElementById("sort");
const gameList = document.getElementById("gameList");
const gameCount = document.getElementById("gameCount");
const totalGames = document.getElementById("totalGames");
const totalPlayers = document.getElementById("totalPlayers");
const lastUpdated = document.getElementById("lastUpdated");
const watchlistButton = document.getElementById("watchlistButton");
const listTitle = document.getElementById("listTitle");
const notice = document.getElementById("notice");

/* =====================================
   WATCHLIST STORAGE
   ===================================== */

function getWatchlist() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(WATCHLIST_KEY) || "[]"
    );

    return Array.isArray(saved)
      ? saved.slice(0, MAX_WATCHLIST).map(String)
      : [];
  } catch {
    return [];
  }
}

function saveWatchlist(list) {
  localStorage.setItem(
    WATCHLIST_KEY,
    JSON.stringify(list.slice(0, MAX_WATCHLIST))
  );

  updateWatchlistButton();
}

function updateWatchlistButton() {
  if (!watchlistButton) return;

  watchlistButton.textContent =
    `My Watchlist (${getWatchlist().length}/5)`;
}

function toggleWatchlist(gameId) {
  const id = String(gameId);
  const list = getWatchlist();
  const index = list.indexOf(id);

  if (index !== -1) {
    list.splice(index, 1);
    saveWatchlist(list);
    renderGames();
    return;
  }

  if (list.length >= MAX_WATCHLIST) {
    alert("Your watchlist is full. Maximum 5 games allowed.");
    return;
  }

  list.push(id);
  saveWatchlist(list);
  renderGames();
}

/* =====================================
   DISCORD FILTER
   ===================================== */

function getDiscordStatus(game) {
  if (game.discord_status) {
    return String(game.discord_status).toLowerCase();
  }

  if (game.discord_verified === true && game.discord_url) {
    return "available";
  }

  if (game.discord_verified === true && !game.discord_url) {
    return "unavailable";
  }

  return "unverified";
}

function matchesDiscordFilter(game) {
  const status = getDiscordStatus(game);

  if (discordFilter === "all") return true;
  if (discordFilter === "with") return status === "available";
  if (discordFilter === "without") return status === "unavailable";

  return status === "unverified";
}

/* =====================================
   FORMATTING
   ===================================== */

function formatNumber(value) {
  const number = Number(value) || 0;

  return number.toLocaleString("en-US");
}

function safeText(value) {
  return String(value ?? "");
}

function escapeHTML(value) {
  return safeText(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function getGameId(game) {
  return String(game.game_id ?? game.id ?? "");
}

function getGameName(game) {
  return game.name || game.title || "Unknown Game";
}

/* =====================================
   GAME FILTERING AND SORTING
   ===================================== */

function getFilteredGames() {
  const query = (searchInput?.value || "")
    .trim()
    .toLowerCase();

  let games = [...allGames];

  if (showingWatchlist) {
    const saved = getWatchlist();
    games = games.filter(game =>
      saved.includes(getGameId(game))
    );
  }

  games = games.filter(game => {
    const searchable = [
      getGameName(game),
      game.creator_name,
      game.creator,
      getGameId(game)
    ].join(" ").toLowerCase();

    return searchable.includes(query);
  });

  games = games.filter(matchesDiscordFilter);

  const sort = sortSelect?.value || "players";

  games.sort((a, b) => {
    if (sort === "players") {
      return (Number(b.player_count ?? b.playing) || 0) -
             (Number(a.player_count ?? a.playing) || 0);
    }

    if (sort === "visits") {
      return (Number(b.visits) || 0) -
             (Number(a.visits) || 0);
    }

    return getGameName(a).localeCompare(getGameName(b));
  });

  return games;
}

/* =====================================
   DISPLAY GAMES
   ===================================== */

function renderGames() {
  if (!gameList) return;

  const games = getFilteredGames();
  const watchlist = getWatchlist();

  if (gameCount) {
    gameCount.textContent = `${games.length} games`;
  }

  if (listTitle) {
    listTitle.textContent = showingWatchlist
      ? "My Watchlist"
      : "Discovered Games";
  }

  if (!games.length) {
    gameList.innerHTML = `
      <p class="empty">
        ${showingWatchlist
          ? "No saved games yet."
          : "No games found. Data may not be connected yet."}
      </p>
    `;
    return;
  }

  gameList.innerHTML = games.map(game => {
    const id = getGameId(game);
    const name = getGameName(game);
    const players = Number(game.player_count ?? game.playing) || 0;
    const visits = Number(game.visits) || 0;
    const saved = watchlist.includes(id);

    const discordStatus = getDiscordStatus(game);

    let discordLabel = "Unverified";
    let discordClass = "discord-unverified";

    if (discordStatus === "available") {
      discordLabel = "With Discord";
      discordClass = "discord-available";
    } else if (discordStatus === "unavailable") {
      discordLabel = "Without Discord";
      discordClass = "discord-unavailable";
    }

    return `
      <div class="game-row">
        <div>
          <strong>${escapeHTML(name)}</strong>
          <br>
          <small>${escapeHTML(game.creator_name || game.creator || "Unknown creator")}</small>
          <br>
          <small class="${discordClass}">
            ${discordLabel}
          </small>
        </div>

        <span>${formatNumber(players)}</span>

        <span>${formatNumber(visits)}</span>

        <button
          type="button"
          data-watch="${escapeHTML(id)}"
          aria-label="${saved ? "Remove from" : "Add to"} watchlist"
        >
          ${saved ? "Saved" : "Save"}
        </button>
      </div>
    `;
  }).join("");
}

/* =====================================
   GAME STATISTICS
   ===================================== */

function updateStatistics() {
  if (totalGames) {
    totalGames.textContent = formatNumber(allGames.length);
  }

  if (totalPlayers) {
    const players = allGames.reduce((sum, game) => {
      return sum +
        (Number(game.player_count ?? game.playing) || 0);
    }, 0);

    totalPlayers.textContent = formatNumber(players);
  }

  if (lastUpdated) {
    lastUpdated.textContent = new Date()
      .toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
      });
  }
}

/* =====================================
   LOAD ROBLOX GAME DATA
   ===================================== */

async function loadGames() {
  if (notice) {
    notice.textContent = "Connecting to Scout Nation game database...";
  }

  try {
    const response = await fetch(API_URL, {
      method: "GET",
      headers: {
        "Accept": "application/json"
      }
    });

    if (!response.ok) {
      throw new Error(`Server returned ${response.status}`);
    }

    const result = await response.json();

    allGames = Array.isArray(result)
      ? result
      : Array.isArray(result.games)
        ? result.games
        : [];

    updateStatistics();
    renderGames();

    if (notice) {
      notice.textContent =
        `Successfully loaded ${allGames.length} games.`;
    }

  } catch (error) {
    console.error("Scout Nation API error:", error);

    if (notice) {
      notice.textContent =
        "Game database is not connected yet. Please try again later.";
    }

    if (gameList && !allGames.length) {
      gameList.innerHTML = `
        <p class="empty">
          Waiting for the Roblox game database connection.
        </p>
      `;
    }
  }
}

/* =====================================
   DISCORD FILTER BUTTONS
   ===================================== */

function createDiscordFilters() {
  const toolbar = document.querySelector(".toolbar");

  if (!toolbar || document.getElementById("discordFilters")) {
    return;
  }

  const wrapper = document.createElement("div");
  wrapper.id = "discordFilters";
  wrapper.className = "discord-filters";

  const filters = [
    ["all", "All Discord statuses"],
    ["with", "With Discord"],
    ["without", "Without Discord"],
    ["unverified", "Unverified"]
  ];

  wrapper.innerHTML = filters.map(([value, label]) => `
    <button
      type="button"
      class="discord-filter ${value === "all" ? "active" : ""}"
      data-discord="${value}"
    >
      ${label}
    </button>
  `).join("");

  toolbar.insertAdjacentElement("afterend", wrapper);
}

/* =====================================
   EVENT LISTENERS
   ===================================== */

searchInput?.addEventListener("input", renderGames);

sortSelect?.addEventListener("change", renderGames);

watchlistButton?.addEventListener("click", () => {
  showingWatchlist = !showingWatchlist;

  watchlistButton.textContent = showingWatchlist
    ? "Show All Games"
    : `My Watchlist (${getWatchlist().length}/5)`;

  renderGames();
});

gameList?.addEventListener("click", event => {
  const button = event.target.closest("[data-watch]");

  if (!button) return;

  toggleWatchlist(button.dataset.watch);
});

document.addEventListener("click", event => {
  const button = event.target.closest("[data-discord]");

  if (!button) return;

  discordFilter = button.dataset.discord;

  document.querySelectorAll(".discord-filter").forEach(item => {
    item.classList.toggle(
      "active",
      item.dataset.discord === discordFilter
    );
  });

  renderGames();
});

/* =====================================
   START WEBSITE
   ===================================== */

createDiscordFilters();
updateWatchlistButton();
loadGames();

// Refresh displayed data every 30 minutes.
setInterval(loadGames, 30 * 60 * 1000);
