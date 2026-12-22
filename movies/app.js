const API      = "https://pujum14h27.execute-api.us-west-2.amazonaws.com";
const OMDB_KEY = "fee9427d";
const OMDB_URL = "https://www.omdbapi.com/";

// ── OMDB Cache ────────────────────────────────────────────────────────────────
const CACHE_SEARCH_TTL = 1000 * 60 * 60 * 24;
const CACHE_DETAIL_TTL = 1000 * 60 * 60 * 24 * 7;
function cacheSet(key, data, ttl) {
  try { localStorage.setItem("omdb_" + key, JSON.stringify({ data, expires: Date.now() + ttl })); } catch (e) {}
}
function cacheGet(key) {
  try {
    const entry = JSON.parse(localStorage.getItem("omdb_" + key));
    if (entry && Date.now() < entry.expires) return entry.data;
    localStorage.removeItem("omdb_" + key);
  } catch (e) {}
  return null;
}

// ── Auth ──────────────────────────────────────────────────────────────────────
let auth         = JSON.parse(localStorage.getItem("downlowe_auth") || "null");
let pendingUsers = [];

function saveAuth(data) { auth = data; localStorage.setItem("downlowe_auth", JSON.stringify(data)); }
function clearAuth()    { auth = null; localStorage.removeItem("downlowe_auth"); }
function isAdminSession() { return !!(auth?.isAdmin || auth?.username === "trevor"); }
function jsonHeaders() {
  const h = { "Content-Type": "application/json" };
  if (auth) h["Authorization"] = `Bearer ${auth.token}`;
  return h;
}

// ── State ─────────────────────────────────────────────────────────────────────
let movies             = [];
let queueIds           = [];
let watchedIds         = [];
let watchedDates       = {};
let editingWatchedDate = null;
let lists              = [];   // array of list objects
let listOrder          = [];   // ordered listIds
let activeTab          = "nominations";
const nowWatching      = new Set();
let sortMode           = "score";
let selected           = null;
let searchTimer        = null;
let authModalMode      = "login";
let openDropdownMovieId    = null;  // which movie has its list-dropdown open
let openRatingTooltipId    = null;  // which movie has its rating tooltip open
let createListForMovieId = null; // movieId that triggered create modal
let editingListId      = null;   // listId being edited inline
let listAddSearchOpen   = null;   // listId with inline add-search open
let modalSelectedMovies = [];    // movies staged in the create-list modal
let modalSearchTimer    = null;
let listAddSearchTimer  = null;
let dragSrcId          = null;   // queue drag
let dragListSrcId      = null;   // list-panel drag
let dragListMovieSrcId = null;   // movie-within-list drag
let currentDragListId  = null;   // which list the movie drag is in
let rankingsPage        = 1;
let rankingsFilter      = "";
let rankingsHideWatched = localStorage.getItem("rankFilter_watched") === "1";
let rankingsHideQueue   = localStorage.getItem("rankFilter_queue")   === "1";
let rankingsHideSeen    = localStorage.getItem("rankFilter_seen")    === "1";
const PAGE_SIZE    = 20;
let chatMessages      = [];
let olderMessages     = [];   // pages loaded via "Load earlier"
let chatHasMore       = false; // server has messages older than current view
let chatReachedStart  = false; // no more pages to load
let chatLoadingEarlier = false;
const _savedChat = localStorage.getItem("chatMinimized");
let chatMinimized = _savedChat !== null ? _savedChat === "true" : window.innerWidth <= 900;
let chatUnread    = 0;
let chatVisible   = true; // tracks if user is scrolled to bottom
let chatInitialized = false;
const chatLastSeenAt = localStorage.getItem("chatLastSeenAt") || "";

const pendingDeletes = new Set();
const pendingVotes   = new Map();
const pendingSeen    = new Set();
const pendingQueue   = new Set();
const expandedCards  = new Set();
const expandedLists  = new Set();
const cardComments   = {};
const editingComment = {};

// ── OMDB ──────────────────────────────────────────────────────────────────────
async function searchOMDB(query) {
  const key = "search_" + query.toLowerCase(), cached = cacheGet(key);
  if (cached) return cached;
  const res = await fetch(`${OMDB_URL}?s=${encodeURIComponent(query)}&type=movie&apikey=${OMDB_KEY}`);
  const data = await res.json();
  const results = data.Search || [];
  if (results.length) cacheSet(key, results, CACHE_SEARCH_TTL);
  return results;
}
async function fetchOMDBDetails(imdbId) {
  const key = "detail_" + imdbId, cached = cacheGet(key);
  if (cached) return cached;
  const res = await fetch(`${OMDB_URL}?i=${imdbId}&apikey=${OMDB_KEY}`);
  const details = await res.json();
  cacheSet(key, details, CACHE_DETAIL_TTL);
  return details;
}

// ── Search UI ─────────────────────────────────────────────────────────────────
document.getElementById("movieInput").addEventListener("input", (e) => {
  const q = e.target.value.trim();
  clearTimeout(searchTimer);
  if (selected) clearSelected();
  if (q.length < 2) { closeDropdown(); return; }
  showSearching();
  searchTimer = setTimeout(async () => renderDropdown(await searchOMDB(q)), 350);
});
document.getElementById("movieInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { closeDropdown(); addMovie(); }
  if (e.key === "Escape") closeDropdown();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrap")) closeDropdown();
  const path = e.composedPath();
  if (!path.some(el => el.classList?.contains("auth-modal")) && !path.some(el => el.classList?.contains("auth-btn"))) closeAuthModal();
  if (!path.some(el => el.classList?.contains("list-dropdown")) && !path.some(el => el.classList?.contains("queue-side-btn"))) closeListDropdown();
  if (!path.some(el => el.classList?.contains("rating-tooltip")) && !path.some(el => el.classList?.contains("rating-avg-btn"))) closeRatingTooltip();
});

function showSearching() { const dd = document.getElementById("dropdown"); dd.innerHTML = '<div class="dropdown-searching">Searching...</div>'; dd.classList.add("open"); }
function renderDropdown(results) {
  const dd = document.getElementById("dropdown");
  if (!results.length) { dd.innerHTML = '<div class="dropdown-searching">No results found</div>'; return; }
  dd.innerHTML = results.slice(0, 6).map(r => `
    <div class="dropdown-item" data-imdb="${escHtml(r.imdbID)}" data-title="${escHtml(r.Title)}" onclick="selectMovie(this)">
      <img src="${r.Poster !== "N/A" ? r.Poster : ""}" alt="" onerror="this.style.display='none'" />
      <div class="di-info"><div class="di-title">${escHtml(r.Title)}</div><div class="di-year">${escHtml(r.Year)}</div></div>
    </div>`).join("");
  dd.classList.add("open");
}
function closeDropdown() { const dd = document.getElementById("dropdown"); dd.classList.remove("open"); dd.innerHTML = ""; }
async function selectMovie(el) {
  const imdbId = el.dataset.imdb;
  const title = el.dataset.title;
  closeDropdown();
  document.getElementById("movieInput").value = title;
  const preview = document.getElementById("preview");
  preview.innerHTML = `<div class="dropdown-searching">Loading details...</div>`;
  preview.classList.add("show");
  const details = await fetchOMDBDetails(imdbId);
  selected = { title: details.Title, posterUrl: details.Poster !== "N/A" ? details.Poster : null, year: details.Year !== "N/A" ? details.Year : null, imdbRating: details.imdbRating !== "N/A" ? details.imdbRating : null, runtime: details.Runtime !== "N/A" ? details.Runtime : null, imdbId: details.imdbID };
  document.getElementById("movieInput").value = selected.title;
  const meta = [selected.year, selected.runtime, selected.imdbRating ? `★ ${selected.imdbRating}` : null].filter(Boolean).join(" · ");
  preview.innerHTML = `${selected.posterUrl ? `<img src="${selected.posterUrl}" alt="${escHtml(selected.title)}" />` : ""}<div class="preview-info"><div class="preview-title">${escHtml(selected.title)}</div><div class="preview-meta">${meta}</div></div><button class="preview-clear" onclick="clearSelected()">✕</button>`;
  document.getElementById("addBtn").style.display = "block";
}
function clearSelected() { selected = null; document.getElementById("movieInput").value = ""; document.getElementById("preview").classList.remove("show"); document.getElementById("preview").innerHTML = ""; document.getElementById("addBtn").style.display = "none"; document.getElementById("movieInput").focus(); }

// ── Auth modal ────────────────────────────────────────────────────────────────
function openAuthModal(mode = "login") { document.getElementById("authModal").classList.add("open"); setAuthMode(mode); }
function closeAuthModal() { const m = document.getElementById("authModal"); if (!m.classList.contains("open")) return; m.classList.remove("open"); document.getElementById("authError").textContent = ""; }
function setAuthMode(mode) {
  authModalMode = mode;
  const r = mode === "register";
  document.getElementById("authModalTitle").textContent     = r ? "Create account" : "Sign in";
  document.getElementById("authSubmitBtn").textContent      = r ? "Create account" : "Sign in";
  document.getElementById("authWarning").style.display      = r ? "block" : "none";
  document.getElementById("toggleToRegister").style.display = r ? "none" : "block";
  document.getElementById("toggleToLogin").style.display    = r ? "block" : "none";
  const authErr = document.getElementById("authError");
  authErr.textContent = "";
  authErr.style.color = "";
}
async function submitAuth() {
  const username = document.getElementById("authUsername").value.trim().toLowerCase();
  const password = document.getElementById("authPassword").value;
  const errorEl  = document.getElementById("authError");
  if (!username || !password) { errorEl.textContent = "Please fill in all fields."; return; }
  const btn = document.getElementById("authSubmitBtn");
  btn.disabled = true; btn.textContent = authModalMode === "login" ? "Signing in..." : "Creating account...";
  try {
    const res  = await fetch(`${API}/auth/${authModalMode === "login" ? "login" : "register"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    const data = await res.json();
    if (!res.ok) { errorEl.textContent = data.error || "Something went wrong."; return; }
    if (data.pending) {
      errorEl.style.color = "var(--green)";
      errorEl.textContent = data.message || "Account requested! Awaiting admin approval.";
      document.getElementById("authUsername").value = "";
      document.getElementById("authPassword").value = "";
      return;
    }
    errorEl.style.color = "";
    saveAuth({ username: data.username, token: data.token, isAdmin: data.isAdmin || false });
    document.getElementById("authUsername").value = "";
    document.getElementById("authPassword").value = "";
    closeAuthModal(); updateAuthUI(); render();
  } catch (e) { errorEl.textContent = "Connection error. Please try again."; }
  finally { btn.disabled = false; btn.textContent = authModalMode === "login" ? "Sign in" : "Create account"; }
}
function logout() { clearAuth(); pendingUsers = []; updateAuthUI(); render(); }

// ── Admin panel ───────────────────────────────────────────────────────────────
function openAdminModal() {
  document.getElementById("adminModal").classList.add("open");
  renderAdminModal();
}
function closeAdminModal() {
  document.getElementById("adminModal").classList.remove("open");
}
function renderAdminModal() {
  const list = document.getElementById("adminPendingList");
  if (!pendingUsers.length) {
    list.innerHTML = '<div class="admin-empty">No pending requests 🎉</div>';
    return;
  }
  list.innerHTML = pendingUsers.map(u => `
    <div class="admin-user-row">
      <div class="admin-user-info">
        <span class="admin-username">${escHtml(u.username)}</span>
        <span class="admin-user-time">${timeAgo(u.createdAt)}</span>
      </div>
      <div class="admin-user-actions">
        <button class="admin-approve-btn" onclick="adminApprove('${escHtml(u.username)}')">Approve</button>
        <button class="admin-reject-btn"  onclick="adminReject('${escHtml(u.username)}')">Reject</button>
      </div>
    </div>`).join("");
}
async function adminApprove(username) {
  try {
    const res = await fetch(`${API}/admin/users/${username}/approve`, { method: "POST", headers: jsonHeaders() });
    if (!res.ok) { alert("Failed to approve."); return; }
    pendingUsers = pendingUsers.filter(u => u.username !== username);
    updateAuthUI(); renderAdminModal();
  } catch (e) { alert("Connection error."); }
}
async function adminReject(username) {
  if (!confirm(`Reject "${username}"? Their username will be freed for re-registration.`)) return;
  try {
    const res = await fetch(`${API}/admin/users/${username}/reject`, { method: "POST", headers: jsonHeaders() });
    if (!res.ok) { alert("Failed to reject."); return; }
    pendingUsers = pendingUsers.filter(u => u.username !== username);
    updateAuthUI(); renderAdminModal();
  } catch (e) { alert("Connection error."); }
}
async function loadAdminData() {
  if (!isAdminSession()) return;
  try {
    const res  = await fetch(`${API}/admin/users`, { headers: jsonHeaders() });
    const data = await res.json();
    pendingUsers = data.pending || [];
    updateAuthUI();
  } catch (e) { console.error("Failed to load admin data:", e); }
}
function updateAuthUI() {
  const btn      = document.getElementById("authBtn");
  const sec      = document.getElementById("suggestSection");
  const adminBtn = document.getElementById("adminBtn");
  const badge    = document.getElementById("adminBadge");
  if (auth) {
    btn.textContent = `${auth.username} · sign out`;
    btn.classList.add("logged-in");
    sec.classList.remove("locked");
    if (isAdminSession()) {
      adminBtn.style.display = "";
      badge.textContent      = pendingUsers.length || "";
      badge.style.display    = pendingUsers.length ? "" : "none";
    } else {
      adminBtn.style.display = "none";
    }
  } else {
    btn.textContent = "Sign in";
    btn.classList.remove("logged-in");
    sec.classList.add("locked");
    adminBtn.style.display = "none";
  }
}

// ── Tab switching ─────────────────────────────────────────────────────────────
function switchTab(tab) {
  activeTab = tab;
  ["nominations","lists","queue","watched"].forEach(t => {
    document.getElementById(`tab-${t}`).classList.toggle("active", t === tab);
    document.getElementById(`${t}Controls`).style.display = t === tab ? "" : "none";
  });
  render();
}

// ── List dropdown portal ──────────────────────────────────────────────────────
function toggleListDropdown(movieId, btnEl) {
  if (openDropdownMovieId === movieId) { closeListDropdown(); return; }
  openDropdownMovieId = movieId;
  renderListDropdown(movieId, btnEl);
}

function renderListDropdown(movieId, btnEl) {
  const portal = document.getElementById("list-dropdown-portal");
  const rect   = btnEl.getBoundingClientRect();

  // Align right edge with button, render off-screen first to measure height
  portal.style.right   = `${window.innerWidth - rect.right}px`;
  portal.style.left    = "auto";
  portal.style.top     = "-9999px";
  portal.style.bottom  = "auto";
  portal.style.display = "block";

  const inQueue   = queueIds.includes(movieId);
  const inWatched = watchedIds.includes(movieId);
  const listItems = lists.map(l => {
    const inList = (l.movieIds || []).includes(movieId);
    const full   = !inList && (l.movieIds || []).length >= 50;
    return `<label class="dd-item${full ? " dd-disabled" : ""}">
      <input type="checkbox" ${inList ? "checked" : ""} ${full ? "disabled" : ""}
        onchange="onDropdownCheckChange('${l.listId}','${movieId}',this.checked,this)" />
      <span class="dd-label">${escHtml(l.title)}</span>
      ${full ? '<span class="dd-full">full</span>' : ""}
    </label>`;
  }).join("");

  portal.innerHTML = `<div class="list-dropdown">
    <label class="dd-item dd-queue-item">
      <input type="checkbox" ${inQueue ? "checked" : ""}
        onchange="onDropdownQueueChange('${movieId}',this.checked,this)" />
      <span class="dd-label dd-queue-label">Theater Queue</span>
    </label>
    <label class="dd-item dd-queue-item">
      <input type="checkbox" ${inWatched ? "checked" : ""}
        onchange="onDropdownWatchedChange('${movieId}',this.checked,this)" />
      <span class="dd-label dd-queue-label">Theater Watched</span>
    </label>
    ${lists.length ? `<div class="dd-divider"></div>${listItems}` : ""}
    <div class="dd-divider"></div>
    <button class="dd-create-btn" onclick="openCreateListModal('${movieId}')">+ Create new list</button>
  </div>`;

  // Measure then flip above/below based on available space
  const dropdown   = portal.querySelector(".list-dropdown");
  const dropH      = dropdown.offsetHeight;
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const spaceAbove = rect.top - 8;

  if (spaceBelow >= dropH || spaceBelow >= spaceAbove) {
    portal.style.top    = `${rect.bottom + 4}px`;
    portal.style.bottom = "auto";
    dropdown.style.maxHeight = `${Math.max(120, spaceBelow)}px`;
  } else {
    portal.style.top    = "auto";
    portal.style.bottom = `${window.innerHeight - rect.top + 4}px`;
    dropdown.style.maxHeight = `${Math.max(120, spaceAbove)}px`;
  }
}

function closeListDropdown() {
  openDropdownMovieId = null;
  const portal = document.getElementById("list-dropdown-portal");
  portal.style.display = "none";
  portal.innerHTML = "";
}

async function onDropdownQueueChange(movieId, checked, cbEl) {
  cbEl.disabled = true;
  try {
    if (checked) await addToQueue(movieId);
    else         await removeFromQueue(movieId);
  } finally { cbEl.disabled = false; }
}

async function onDropdownWatchedChange(movieId, checked, cbEl) {
  cbEl.disabled = true;
  try {
    if (checked) {
      const now = new Date().toISOString();
      watchedIds   = [movieId, ...watchedIds.filter(id => id !== movieId)];
      watchedDates = { ...watchedDates, [movieId]: now };
      render();
      await fetch(`${API}/watched`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId, watchedAt: now }) });
    } else {
      await removeFromWatched(movieId);
    }
  } catch (e) { console.error("Watched toggle failed:", e); }
  finally { cbEl.disabled = false; }
}

async function onDropdownCheckChange(listId, movieId, checked, cbEl) {
  cbEl.disabled = true;
  try {
    if (checked) await addMovieToList(listId, movieId);
    else         await removeMovieFromList(listId, movieId);
  } finally { cbEl.disabled = false; }
}

function movieInAnyCollection(movieId) {
  return queueIds.includes(movieId) || watchedIds.includes(movieId) || lists.some(l => (l.movieIds || []).includes(movieId));
}

// ── Resolve / create a movie in the DB from OMDB data ─────────────────────────
async function resolveOrCreateMovie(omdbData) {
  const existing = movies.find(m => (omdbData.imdbId && m.imdbId === omdbData.imdbId) || (omdbData.movieId && m.movieId === omdbData.movieId));
  if (existing) return existing.movieId;
  const res = await fetch(`${API}/movies`, {
    method: "POST", headers: jsonHeaders(),
    body: JSON.stringify({ title: omdbData.title, posterUrl: omdbData.posterUrl || null, year: omdbData.year || null, imdbRating: omdbData.imdbRating || null, runtime: omdbData.runtime || null, imdbId: omdbData.imdbId || null }),
  });
  const movie = await res.json();
  if (res.status === 409) {
    const found = movies.find(m => m.title.toLowerCase() === omdbData.title.toLowerCase());
    if (found) return found.movieId;
  }
  if (!res.ok) throw new Error(movie.error || "Failed to add movie");
  if (!movies.find(m => m.movieId === movie.movieId)) movies.push(movie);
  return movie.movieId;
}

// ── Create list modal ─────────────────────────────────────────────────────────
function openCreateListModal(movieId) {
  createListForMovieId = movieId;
  closeListDropdown();
  const seed = movieId ? movies.find(m => m.movieId === movieId) : null;
  modalSelectedMovies = seed ? [{ movieId: seed.movieId, imdbId: seed.imdbId || null, title: seed.title, posterUrl: seed.posterUrl }] : [];
  document.getElementById("newListTitle").value = "";
  document.getElementById("newListDesc").value  = "";
  document.getElementById("createListError").textContent = "";
  document.getElementById("modalMovieSearchInput").value = "";
  document.getElementById("modalMovieResults").style.display = "none";
  renderModalSelectedMovies();
  document.getElementById("createListModal").classList.add("open");
  setTimeout(() => document.getElementById("newListTitle").focus(), 50);
}
function closeCreateListModal() {
  document.getElementById("createListModal").classList.remove("open");
  createListForMovieId = null;
  modalSelectedMovies  = [];
}
async function submitCreateList() {
  if (!auth) { closeCreateListModal(); openAuthModal(); return; }
  const title = document.getElementById("newListTitle").value.trim();
  const desc  = document.getElementById("newListDesc").value.trim();
  const errorEl = document.getElementById("createListError");
  if (!title) { errorEl.textContent = "Please enter a list name."; return; }
  try {
    const res  = await fetch(`${API}/lists`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ title, description: desc }) });
    const data = await res.json();
    if (!res.ok) { errorEl.textContent = data.error || "Failed to create list."; return; }
    lists     = [data.list, ...lists];
    listOrder = data.listOrder;
    if (modalSelectedMovies.length) {
      const listId  = data.list.listId;
      const movieIds = await Promise.all(modalSelectedMovies.map(m => resolveOrCreateMovie(m)));
      await Promise.all(movieIds.map(movieId =>
        fetch(`${API}/lists/${listId}/movies`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId }) })
      ));
      const list = lists.find(l => l.listId === listId);
      if (list) list.movieIds = movieIds;
    }
    closeCreateListModal();
    if (activeTab === "lists") render();
  } catch (e) { errorEl.textContent = "Connection error."; }
}

// ── Modal movie search (OMDB) ─────────────────────────────────────────────────
function onModalMovieSearch(query) {
  clearTimeout(modalSearchTimer);
  const q       = query.trim();
  const results = document.getElementById("modalMovieResults");
  if (!q || q.length < 2) { results.style.display = "none"; results.innerHTML = ""; return; }
  results.innerHTML = '<div class="modal-movie-no-results">Searching…</div>';
  results.style.display = "block";
  modalSearchTimer = setTimeout(async () => {
    const matches = await searchOMDB(q);
    if (!matches.length) { results.innerHTML = '<div class="modal-movie-no-results">No results found</div>'; return; }
    results.innerHTML = matches.slice(0, 6).map(r => `
      <div class="modal-movie-result-item" onmousedown="selectModalMovieFromOMDB('${r.imdbID}')">
        ${r.Poster !== "N/A" ? `<img src="${escHtml(r.Poster)}" alt="" />` : `<div class="modal-result-placeholder">🎬</div>`}
        <span class="modal-result-title">${escHtml(r.Title)}</span>
        ${r.Year ? `<span class="modal-result-year">${r.Year}</span>` : ""}
      </div>`).join("");
  }, 350);
}

async function selectModalMovieFromOMDB(imdbId) {
  if (modalSelectedMovies.some(m => m.imdbId === imdbId)) return;
  document.getElementById("modalMovieResults").style.display = "none";
  document.getElementById("modalMovieSearchInput").value = "";
  const d = await fetchOMDBDetails(imdbId);
  modalSelectedMovies.push({
    imdbId,
    title:      d.Title,
    posterUrl:  d.Poster      !== "N/A" ? d.Poster      : null,
    year:       d.Year        !== "N/A" ? d.Year        : null,
    imdbRating: d.imdbRating  !== "N/A" ? d.imdbRating  : null,
    runtime:    d.Runtime     !== "N/A" ? d.Runtime     : null,
  });
  renderModalSelectedMovies();
}

function removeModalMovie(id) {
  modalSelectedMovies = modalSelectedMovies.filter(m => (m.imdbId || m.movieId) !== id);
  renderModalSelectedMovies();
}

function renderModalSelectedMovies() {
  const el = document.getElementById("modalSelectedMovies");
  if (!el) return;
  if (!modalSelectedMovies.length) { el.innerHTML = ""; return; }
  el.innerHTML = modalSelectedMovies.map(m => `
    <div class="modal-selected-chip">
      ${m.posterUrl ? `<img src="${escHtml(m.posterUrl)}" alt="" />` : ""}
      <span>${escHtml(m.title)}</span>
      <button class="modal-chip-remove" onclick="removeModalMovie('${escHtml(m.imdbId || m.movieId)}')" title="Remove">✕</button>
    </div>`).join("");
}

// ── List inline add-movie search (OMDB) ───────────────────────────────────────
function openListAddSearch(listId) {
  listAddSearchOpen = listId;
  expandedLists.add(listId);
  render();
  setTimeout(() => document.getElementById(`listAddInput-${listId}`)?.focus(), 50);
}

function closeListAddSearch() {
  listAddSearchOpen = null;
  render();
}

function onListAddSearch(listId, query) {
  clearTimeout(listAddSearchTimer);
  const q       = query.trim();
  const results = document.getElementById(`listAddResults-${listId}`);
  if (!results) return;
  if (!q || q.length < 2) { results.innerHTML = ""; return; }
  results.innerHTML = '<div class="list-add-no-results">Searching…</div>';
  listAddSearchTimer = setTimeout(async () => {
    const matches = await searchOMDB(q);
    const el = document.getElementById(`listAddResults-${listId}`);
    if (!el) return;
    if (!matches.length) { el.innerHTML = '<div class="list-add-no-results">No results found</div>'; return; }
    el.innerHTML = matches.slice(0, 6).map(r => `
      <div class="list-add-result-item" onmousedown="selectListAddMovieFromOMDB('${listId}','${r.imdbID}')">
        ${r.Poster !== "N/A" ? `<img src="${escHtml(r.Poster)}" alt="" />` : `<div class="list-add-placeholder">🎬</div>`}
        <span class="list-add-result-title">${escHtml(r.Title)}</span>
        ${r.Year ? `<span class="list-add-result-year">${r.Year}</span>` : ""}
      </div>`).join("");
  }, 350);
}

async function selectListAddMovieFromOMDB(listId, imdbId) {
  closeListAddSearch();
  const d = await fetchOMDBDetails(imdbId);
  const movieId = await resolveOrCreateMovie({
    imdbId,
    title:      d.Title,
    posterUrl:  d.Poster     !== "N/A" ? d.Poster     : null,
    year:       d.Year       !== "N/A" ? d.Year       : null,
    imdbRating: d.imdbRating !== "N/A" ? d.imdbRating : null,
    runtime:    d.Runtime    !== "N/A" ? d.Runtime    : null,
  });
  await addMovieToList(listId, movieId);
}

// ── Add movie ─────────────────────────────────────────────────────────────────
async function addMovie() {
  if (!auth) { openAuthModal(); return; }
  const titleInput = document.getElementById("movieInput");
  const title      = selected ? selected.title : titleInput.value.trim();
  if (!title) return;
  if (movies.some(m => m.title.toLowerCase() === title.toLowerCase())) { alert(`"${title}" is already on the list!`); return; }
  const btn = document.getElementById("addBtn");
  btn.disabled = true; btn.textContent = "Adding...";
  try {
    const res   = await fetch(`${API}/movies`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ title, posterUrl: selected?.posterUrl || null, year: selected?.year || null, imdbRating: selected?.imdbRating || null, runtime: selected?.runtime || null, imdbId: selected?.imdbId || null }) });
    const movie = await res.json();
    movies.push(movie);
    titleInput.value = ""; clearSelected(); render();
  } catch (e) { alert("Failed to add movie."); }
  finally { btn.disabled = false; btn.textContent = "+ Add"; }
}

// ── Vote ──────────────────────────────────────────────────────────────────────
async function vote(movieId, direction) {
  if (!auth) { openAuthModal(); return; }
  const movie = movies.find(m => m.movieId === movieId); if (!movie) return;
  const username = auth.username;
  const wasUp = (movie.upvoters || []).includes(username), wasDown = (movie.downvoters || []).includes(username);
  if (wasUp)   { movie.upvotes--;   movie.upvoters   = movie.upvoters.filter(u => u !== username); }
  if (wasDown) { movie.downvotes--; movie.downvoters = movie.downvoters.filter(u => u !== username); }
  const toggling = (wasUp && direction === 1) || (wasDown && direction === -1);
  if (!toggling) {
    if (direction === 1)  { movie.upvotes++;   movie.upvoters   = [...(movie.upvoters   || []), username]; }
    if (direction === -1) { movie.downvotes++; movie.downvoters = [...(movie.downvoters || []), username]; }
  }
  pendingVotes.set(movieId, direction); render();
  try { await fetch(`${API}/vote`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId, direction }) }); }
  catch (e) { console.error("Vote failed:", e); } finally { pendingVotes.delete(movieId); }
}

// ── Delete movie ──────────────────────────────────────────────────────────────
async function deleteMovie(movieId) {
  if (!auth) { openAuthModal(); return; }
  if (!confirm("Remove this movie?")) return;
  pendingDeletes.add(movieId);
  movies     = movies.filter(m => m.movieId !== movieId);
  queueIds   = queueIds.filter(id => id !== movieId);
  watchedIds = watchedIds.filter(id => id !== movieId);
  const { [movieId]: _dropDate, ...restDates } = watchedDates;
  watchedDates = restDates;
  nowWatching.delete(movieId);
  lists      = lists.map(l => ({ ...l, movieIds: (l.movieIds || []).filter(id => id !== movieId) }));
  render();
  try {
    await Promise.all([
      fetch(`${API}/movies/${movieId}`,      { method: "DELETE", headers: jsonHeaders() }),
      fetch(`${API}/nowwatching/${movieId}`, { method: "DELETE", headers: jsonHeaders() }),
    ]);
  } catch (e) { console.error("Delete failed:", e); } finally { pendingDeletes.delete(movieId); }
}

// ── Seen ──────────────────────────────────────────────────────────────────────
async function toggleSeen(movieId) {
  if (!auth) { openAuthModal(); return; }
  const movie = movies.find(m => m.movieId === movieId); if (!movie) return;
  const username = auth.username, seen = (movie.seenBy || []).includes(username);
  movie.seenBy = seen ? (movie.seenBy || []).filter(u => u !== username) : [...(movie.seenBy || []), username];
  pendingSeen.add(movieId); render();
  try { await fetch(`${API}/seen`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId }) }); }
  catch (e) { console.error("Seen toggle failed:", e); } finally { pendingSeen.delete(movieId); }
}

// ── Ratings ───────────────────────────────────────────────────────────────────
async function rateMovie(movieId, rating) {
  if (!auth) { openAuthModal(); return; }
  const movie = movies.find(m => m.movieId === movieId);
  if (!movie) return;
  const current = (movie.ratings || {})[auth.username];
  if (current === rating) {
    // Toggle off — unrate
    const ratings = { ...(movie.ratings || {}) };
    delete ratings[auth.username];
    movie.ratings = ratings;
    render();
    try { await fetch(`${API}/ratings/${movieId}`, { method: "DELETE", headers: jsonHeaders() }); }
    catch (e) { console.error("Remove rating failed:", e); }
  } else {
    movie.ratings = { ...(movie.ratings || {}), [auth.username]: rating };
    render();
    try { await fetch(`${API}/ratings`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId, rating }) }); }
    catch (e) { console.error("Set rating failed:", e); }
  }
}

function onStarHover(movieId, val) {
  document.querySelectorAll(`.rating-star-btn[data-movie="${movieId}"]`).forEach(btn => {
    btn.classList.toggle("hovered", parseInt(btn.dataset.val) <= val);
  });
}
function onStarLeave(movieId) {
  document.querySelectorAll(`.rating-star-btn[data-movie="${movieId}"]`).forEach(btn => {
    btn.classList.remove("hovered");
  });
}

function openRatingTooltip(movieId, btnEl) {
  if (openRatingTooltipId === movieId) { closeRatingTooltip(); return; }
  openRatingTooltipId = movieId;
  const movie   = movies.find(m => m.movieId === movieId);
  const ratings = movie?.ratings || {};
  const entries = Object.entries(ratings).sort((a, b) => b[1] - a[1]);
  const portal  = document.getElementById("rating-tooltip-portal");
  const rect    = btnEl.getBoundingClientRect();
  portal.style.top     = `${rect.bottom + 4}px`;
  portal.style.right   = `${window.innerWidth - rect.right}px`;
  portal.style.left    = "auto";
  portal.style.display = "block";
  const rows = entries.length
    ? entries.map(([user, r]) => {
        const stars = r === 0
          ? `<span class="rt-zero-star">☆<span class="rt-zero-num">0</span></span>`
          : `<span class="rt-stars">${"★".repeat(r)}${"☆".repeat(5 - r)}</span>`;
        return `<div class="rt-row"><span class="rt-user">${escHtml(user)}</span>${stars}</div>`;
      }).join("")
    : `<div class="rt-empty">No ratings yet</div>`;
  portal.innerHTML = `<div class="rating-tooltip">
    <div class="rt-title">Ratings (${entries.length})</div>
    ${rows}
  </div>`;
}
function closeRatingTooltip() {
  openRatingTooltipId = null;
  const portal = document.getElementById("rating-tooltip-portal");
  portal.style.display = "none";
  portal.innerHTML = "";
}

// ── Queue ─────────────────────────────────────────────────────────────────────
async function addToQueue(movieId) {
  if (!auth) { openAuthModal(); return; }
  if (queueIds.includes(movieId)) return;
  queueIds = [...queueIds, movieId];
  pendingQueue.add(movieId); render();
  try { await fetch(`${API}/queue`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId }) }); }
  catch (e) { queueIds = queueIds.filter(id => id !== movieId); render(); }
  finally { pendingQueue.delete(movieId); }
}
async function removeFromQueue(movieId) {
  if (!auth) { openAuthModal(); return; }
  queueIds = queueIds.filter(id => id !== movieId);
  nowWatching.delete(movieId);
  pendingQueue.add(movieId); render();
  try { await fetch(`${API}/queue/${movieId}`, { method: "DELETE", headers: jsonHeaders() }); }
  catch (e) { console.error("Remove from queue failed:", e); } finally { pendingQueue.delete(movieId); }
}

// ── Watched ───────────────────────────────────────────────────────────────────
async function toggleNowWatching(movieId) {
  if (nowWatching.has(movieId)) {
    nowWatching.delete(movieId);
    render();
    try { await fetch(`${API}/nowwatching/${movieId}`, { method: "DELETE", headers: jsonHeaders() }); }
    catch (e) { console.error("Remove now-watching failed:", e); }
    return;
  }
  nowWatching.add(movieId);
  render();
  const movie = movies.find(m => m.movieId === movieId);
  if (movie && auth) {
    try {
      await fetch(`${API}/nowwatching`, {
        method:  "POST",
        headers: jsonHeaders(),
        body:    JSON.stringify({ movieId, movieTitle: movie.title, imdbId: movie.imdbId || null }),
      });
    } catch (e) { console.error("Now-watching update failed:", e); }
  }
}

async function moveToWatched(movieId) {
  if (!auth) { openAuthModal(); return; }
  const now = new Date().toISOString();
  nowWatching.delete(movieId);
  queueIds     = queueIds.filter(id => id !== movieId);
  watchedIds   = [movieId, ...watchedIds.filter(id => id !== movieId)];
  watchedDates = { ...watchedDates, [movieId]: now };
  render();
  try {
    await Promise.all([
      fetch(`${API}/watched`,              { method: "POST",   headers: jsonHeaders(), body: JSON.stringify({ movieId, watchedAt: now }) }),
      fetch(`${API}/nowwatching/${movieId}`, { method: "DELETE", headers: jsonHeaders() }),
    ]);
  } catch (e) { console.error("Move to watched failed:", e); }
}

async function removeFromWatched(movieId) {
  if (!auth) { openAuthModal(); return; }
  const movie = movies.find(m => m.movieId === movieId);
  if (!confirm(`Remove "${movie?.title || "this movie"}" from Watched?`)) return;
  watchedIds = watchedIds.filter(id => id !== movieId);
  const { [movieId]: _drop, ...restDates } = watchedDates;
  watchedDates = restDates;
  render();
  try { await fetch(`${API}/watched/${movieId}`, { method: "DELETE", headers: jsonHeaders() }); }
  catch (e) { console.error("Remove from watched failed:", e); }
}

// ── Queue drag ────────────────────────────────────────────────────────────────
function onDragStart(e, movieId) {
  dragSrcId = movieId; e.dataTransfer.effectAllowed = "move";
  setTimeout(() => document.querySelector(`.queue-card-wrapper[data-id="${movieId}"]`)?.classList.add("dragging"), 0);
}
function onDragOver(e, movieId) {
  e.preventDefault(); e.dataTransfer.dropEffect = "move";
  document.querySelectorAll(".queue-card-wrapper.drag-over").forEach(el => el.classList.remove("drag-over"));
  if (movieId !== dragSrcId) document.querySelector(`.queue-card-wrapper[data-id="${movieId}"]`)?.classList.add("drag-over");
}
function onDragEnd() {
  dragSrcId = null;
  document.querySelectorAll(".queue-card-wrapper.dragging,.queue-card-wrapper.drag-over").forEach(el => el.classList.remove("dragging","drag-over"));
}
async function onDrop(e, targetId) {
  e.preventDefault();
  if (!dragSrcId || dragSrcId === targetId) return;
  const si = queueIds.indexOf(dragSrcId), ti = queueIds.indexOf(targetId);
  if (si === -1 || ti === -1) return;
  const newOrder = [...queueIds]; newOrder.splice(si, 1); newOrder.splice(ti, 0, dragSrcId);
  queueIds = newOrder; render();
  try { await fetch(`${API}/queue`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ movieIds: queueIds }) }); }
  catch (e) { console.error("Reorder failed:", e); }
}

// ── List panel drag (reorder lists) ──────────────────────────────────────────
function onListDragStart(e, listId) {
  dragListSrcId = listId; e.dataTransfer.effectAllowed = "move"; e.stopPropagation();
  setTimeout(() => document.querySelector(`.list-panel[data-list-id="${listId}"]`)?.classList.add("dragging"), 0);
}
function onListDragOver(e, listId) {
  e.preventDefault(); e.stopPropagation();
  document.querySelectorAll(".list-panel.drag-over").forEach(el => el.classList.remove("drag-over"));
  if (listId !== dragListSrcId) document.querySelector(`.list-panel[data-list-id="${listId}"]`)?.classList.add("drag-over");
}
function onListDragEnd() {
  dragListSrcId = null;
  document.querySelectorAll(".list-panel.dragging,.list-panel.drag-over").forEach(el => el.classList.remove("dragging","drag-over"));
}
async function onListDrop(e, targetId) {
  e.preventDefault(); e.stopPropagation();
  if (!dragListSrcId || dragListSrcId === targetId) return;
  const si = listOrder.indexOf(dragListSrcId), ti = listOrder.indexOf(targetId);
  if (si === -1 || ti === -1) return;
  const newOrder = [...listOrder]; newOrder.splice(si, 1); newOrder.splice(ti, 0, dragListSrcId);
  listOrder = newOrder; render();
  try { await fetch(`${API}/listorder`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ listIds: listOrder }) }); }
  catch (e) { console.error("List reorder failed:", e); }
}

// ── List movie drag (reorder movies within a list) ────────────────────────────
function onListMovieDragStart(e, listId, movieId) {
  dragListMovieSrcId = movieId; currentDragListId = listId; e.dataTransfer.effectAllowed = "move"; e.stopPropagation();
  setTimeout(() => document.querySelector(`.list-movie-wrapper[data-id="${movieId}"][data-list="${listId}"]`)?.classList.add("dragging"), 0);
}
function onListMovieDragOver(e, listId, movieId) {
  e.preventDefault(); e.stopPropagation();
  document.querySelectorAll(".list-movie-wrapper.drag-over").forEach(el => el.classList.remove("drag-over"));
  if (movieId !== dragListMovieSrcId) document.querySelector(`.list-movie-wrapper[data-id="${movieId}"][data-list="${listId}"]`)?.classList.add("drag-over");
}
function onListMovieDragEnd() {
  dragListMovieSrcId = null; currentDragListId = null;
  document.querySelectorAll(".list-movie-wrapper.dragging,.list-movie-wrapper.drag-over").forEach(el => el.classList.remove("dragging","drag-over"));
}
async function onListMovieDrop(e, listId, targetId) {
  e.preventDefault(); e.stopPropagation();
  if (!dragListMovieSrcId || dragListMovieSrcId === targetId || listId !== currentDragListId) return;
  const list = lists.find(l => l.listId === listId); if (!list) return;
  const ids = [...(list.movieIds || [])];
  const si = ids.indexOf(dragListMovieSrcId), ti = ids.indexOf(targetId);
  if (si === -1 || ti === -1) return;
  ids.splice(si, 1); ids.splice(ti, 0, dragListMovieSrcId);
  list.movieIds = ids; render();
  try { await fetch(`${API}/lists/${listId}/order`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ movieIds: ids }) }); }
  catch (e) { console.error("List movie reorder failed:", e); }
}

// ── Touch drag-and-drop (all three drag systems) ─────────────────────────────
let touchDrag = null;

function initTouchDrag() {
  document.addEventListener("touchstart",  handleTouchStart,  { passive: false });
  document.addEventListener("touchmove",   handleTouchMove,   { passive: false });
  document.addEventListener("touchend",    handleTouchEnd);
  document.addEventListener("touchcancel", handleTouchCancel);
}

// Identify which draggable element and system a touch target belongs to.
// Check list-movie before queue-card since list-movie wrappers carry both classes.
function getTouchDraggable(target) {
  const handle = target.closest(".drag-handle, .list-drag-grip");
  if (!handle) return null;
  const listMovie = handle.closest(".list-movie-wrapper");
  if (listMovie) return { el: listMovie, type: "listMovie", id: listMovie.dataset.id, listId: listMovie.dataset.list };
  const queueCard = handle.closest(".queue-card-wrapper");
  if (queueCard) return { el: queueCard, type: "queue", id: queueCard.dataset.id };
  const listPanel = handle.closest(".list-panel");
  if (listPanel) return { el: listPanel, type: "list", id: listPanel.dataset.listId };
  return null;
}

function getDragSelector(type) {
  if (type === "listMovie") return ".list-movie-wrapper";
  if (type === "list")      return ".list-panel";
  return ".queue-card-wrapper:not(.list-movie-wrapper)";
}

function handleTouchStart(e) {
  const draggable = getTouchDraggable(e.touches[0].target);
  if (!draggable) return;
  e.preventDefault(); // prevent scroll while dragging from a handle
  const touch = e.touches[0];
  const rect  = draggable.el.getBoundingClientRect();
  const clone = draggable.el.cloneNode(true);
  Object.assign(clone.style, {
    position: "fixed", top: rect.top + "px", left: rect.left + "px",
    width: rect.width + "px", opacity: "0.82", pointerEvents: "none",
    zIndex: "9999", boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
    transform: "scale(1.02)", transition: "none",
  });
  document.body.appendChild(clone);
  draggable.el.classList.add("dragging");
  touchDrag = {
    ...draggable, clone,
    offsetX: touch.clientX - rect.left,
    offsetY: touch.clientY - rect.top,
    targetEl: null,
  };
}

function handleTouchMove(e) {
  if (!touchDrag) return;
  e.preventDefault();
  const touch = e.touches[0];
  touchDrag.clone.style.top  = (touch.clientY - touchDrag.offsetY) + "px";
  touchDrag.clone.style.left = (touch.clientX - touchDrag.offsetX) + "px";
  // Briefly hide clone so elementFromPoint finds the real element beneath
  touchDrag.clone.style.visibility = "hidden";
  const under = document.elementFromPoint(touch.clientX, touch.clientY);
  touchDrag.clone.style.visibility = "";
  const sel = getDragSelector(touchDrag.type);
  document.querySelectorAll(`${sel}.drag-over`).forEach(el => el.classList.remove("drag-over"));
  let target = under?.closest(sel);
  if (touchDrag.type === "listMovie" && target?.dataset.list !== touchDrag.listId) target = null;
  if (target && target !== touchDrag.el) { target.classList.add("drag-over"); touchDrag.targetEl = target; }
  else touchDrag.targetEl = null;
}

function cleanupTouchDrag() {
  if (!touchDrag) return;
  touchDrag.clone.remove();
  touchDrag.el.classList.remove("dragging");
  document.querySelectorAll(`${getDragSelector(touchDrag.type)}.drag-over`).forEach(el => el.classList.remove("drag-over"));
}

function handleTouchCancel() {
  cleanupTouchDrag();
  touchDrag = null;
}

async function handleTouchEnd() {
  if (!touchDrag) return;
  const { type, id, listId, targetEl } = touchDrag;
  cleanupTouchDrag();
  touchDrag = null;
  if (!targetEl) return;
  const targetId = type === "list" ? targetEl.dataset.listId : targetEl.dataset.id;
  if (id === targetId) return;
  if (type === "queue") {
    const si = queueIds.indexOf(id), ti = queueIds.indexOf(targetId);
    if (si === -1 || ti === -1) return;
    const newOrder = [...queueIds]; newOrder.splice(si, 1); newOrder.splice(ti, 0, id);
    queueIds = newOrder; render();
    try { await fetch(`${API}/queue`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ movieIds: queueIds }) }); }
    catch (err) { console.error("Touch queue reorder failed:", err); }
  } else if (type === "listMovie") {
    const list = lists.find(l => l.listId === listId); if (!list) return;
    const ids = [...(list.movieIds || [])];
    const si = ids.indexOf(id), ti = ids.indexOf(targetId);
    if (si === -1 || ti === -1) return;
    ids.splice(si, 1); ids.splice(ti, 0, id);
    list.movieIds = ids; render();
    try { await fetch(`${API}/lists/${listId}/order`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ movieIds: ids }) }); }
    catch (err) { console.error("Touch list movie reorder failed:", err); }
  } else if (type === "list") {
    const si = listOrder.indexOf(id), ti = listOrder.indexOf(targetId);
    if (si === -1 || ti === -1) return;
    const newOrder = [...listOrder]; newOrder.splice(si, 1); newOrder.splice(ti, 0, id);
    listOrder = newOrder; render();
    try { await fetch(`${API}/listorder`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ listIds: listOrder }) }); }
    catch (err) { console.error("Touch list reorder failed:", err); }
  }
}

// ── List CRUD ─────────────────────────────────────────────────────────────────
function toggleListExpanded(listId) {
  if (expandedLists.has(listId)) expandedLists.delete(listId);
  else expandedLists.add(listId);
  render();
}
function startEditList(listId) { editingListId = listId; render(); }
function cancelEditList() { editingListId = null; render(); }
async function saveEditList(listId) {
  const title = document.getElementById(`edit-list-title-${listId}`)?.value.trim();
  const desc  = document.getElementById(`edit-list-desc-${listId}`)?.value.trim();
  if (!title) return;
  try {
    await fetch(`${API}/lists/${listId}`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ title, description: desc || "" }) });
    const list = lists.find(l => l.listId === listId);
    if (list) { list.title = title; list.description = desc || ""; }
    editingListId = null; render();
  } catch (e) { alert("Failed to save."); }
}
async function deleteList(listId) {
  if (!confirm("Delete this list?")) return;
  lists     = lists.filter(l => l.listId !== listId);
  listOrder = listOrder.filter(id => id !== listId);
  render();
  try { await fetch(`${API}/lists/${listId}`, { method: "DELETE", headers: jsonHeaders() }); }
  catch (e) { console.error("Delete list failed:", e); }
}
async function addMovieToList(listId, movieId) {
  const list = lists.find(l => l.listId === listId); if (!list) return;
  if ((list.movieIds || []).includes(movieId)) return;
  list.movieIds = [...(list.movieIds || []), movieId];
  try { await fetch(`${API}/lists/${listId}/movies`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ movieId }) }); }
  catch (e) { list.movieIds = (list.movieIds || []).filter(id => id !== movieId); console.error(e); }
  render();
}
async function removeMovieFromList(listId, movieId) {
  const list = lists.find(l => l.listId === listId); if (!list) return;
  list.movieIds = (list.movieIds || []).filter(id => id !== movieId);
  render();
  try { await fetch(`${API}/lists/${listId}/movies/${movieId}`, { method: "DELETE", headers: jsonHeaders() }); }
  catch (e) { console.error("Remove from list failed:", e); }
}

// ── Comments ──────────────────────────────────────────────────────────────────
async function toggleComments(movieId) {
  if (expandedCards.has(movieId)) { expandedCards.delete(movieId); render(); return; }
  expandedCards.add(movieId); render();
  if (!cardComments[movieId]) await fetchComments(movieId);
  else renderCommentsSection(movieId);
}
async function fetchComments(movieId) {
  try {
    const res = await fetch(`${API}/comments/${movieId}`);
    cardComments[movieId] = await res.json();
    refreshCommentCount(movieId);
    if (expandedCards.has(movieId)) renderCommentsSection(movieId);
  } catch (e) { console.error("Failed to load comments:", e); }
}
function renderCommentsSection(movieId) {
  document.querySelectorAll(`#comments-section-${movieId}`).forEach(section => {
    const comments = cardComments[movieId];
    if (!comments) { section.innerHTML = '<div class="comments-loading">Loading...</div>'; return; }
    const items = comments.map(c => {
      const isOwn = auth?.username === c.username, isEditing = editingComment[c.commentId];
      if (isEditing) return `<div class="comment-item editing"><span class="comment-username">${escHtml(c.username)}</span><textarea id="edit-input-${c.commentId}" class="comment-edit-input">${escHtml(c.text)}</textarea><div class="comment-edit-btns"><button class="comment-action-btn save" onclick="saveEditComment('${movieId}','${c.commentId}')">Save</button><button class="comment-action-btn" onclick="cancelEdit('${c.commentId}','${movieId}')">Cancel</button></div></div>`;
      return `<div class="comment-item"><div class="comment-header"><span class="comment-username">${escHtml(c.username)}</span><span class="comment-time">${timeAgo(c.createdAt)}${c.editedAt ? " · edited" : ""}</span>${isOwn ? `<div class="comment-actions"><button class="comment-action-btn" onclick="startEdit('${c.commentId}','${movieId}')">edit</button><button class="comment-action-btn danger" onclick="deleteComment('${movieId}','${c.commentId}')">delete</button></div>` : ""}</div><div class="comment-text">${escHtml(c.text)}</div></div>`;
    }).join("");
    const addForm = auth ? `<div class="add-comment-row"><textarea id="comment-input-${movieId}" class="comment-input" placeholder="Add a comment..." rows="2"></textarea><button id="comment-submit-${movieId}" class="comment-submit-btn" onclick="addComment('${movieId}')">Post</button></div>` : `<p class="comments-login-prompt"><a href="#" onclick="openAuthModal(); return false;">Sign in</a> to comment</p>`;
    section.innerHTML = `<div class="comments-list">${items || '<div class="no-comments">No comments yet — be the first!</div>'}</div>${addForm}`;
  });
}
async function addComment(movieId) {
  if (!auth) { openAuthModal(); return; }
  const input = document.getElementById(`comment-input-${movieId}`);
  const text = input?.value?.trim(); if (!text) return;
  const btn = document.getElementById(`comment-submit-${movieId}`);
  if (btn) { btn.disabled = true; btn.textContent = "Posting..."; }
  try {
    const res = await fetch(`${API}/comments/${movieId}`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ text }) });
    const comment = await res.json();
    cardComments[movieId] = [...(cardComments[movieId] || []), comment];
    input.value = ""; renderCommentsSection(movieId); refreshCommentCount(movieId);
  } catch (e) { alert("Failed to post comment."); }
  finally { if (btn) { btn.disabled = false; btn.textContent = "Post"; } }
}
function startEdit(commentId, movieId) { editingComment[commentId] = true; renderCommentsSection(movieId); }
function cancelEdit(commentId, movieId) { delete editingComment[commentId]; renderCommentsSection(movieId); }
async function saveEditComment(movieId, commentId) {
  const input = document.getElementById(`edit-input-${commentId}`);
  const text = input?.value?.trim(); if (!text) return;
  try {
    const res = await fetch(`${API}/comments/${movieId}/${commentId}`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ text }) });
    const updated = await res.json();
    cardComments[movieId] = cardComments[movieId].map(c => c.commentId === commentId ? updated : c);
    delete editingComment[commentId]; renderCommentsSection(movieId);
  } catch (e) { alert("Failed to save edit."); }
}
async function deleteComment(movieId, commentId) {
  if (!confirm("Delete this comment?")) return;
  try {
    await fetch(`${API}/comments/${movieId}/${commentId}`, { method: "DELETE", headers: jsonHeaders() });
    cardComments[movieId] = cardComments[movieId].filter(c => c.commentId !== commentId);
    renderCommentsSection(movieId); refreshCommentCount(movieId);
  } catch (e) { alert("Failed to delete comment."); }
}
function refreshCommentCount(movieId) {
  const count = cardComments[movieId]?.length ?? 0;
  document.querySelectorAll(`#comment-count-${movieId}`).forEach(el => { el.textContent = `${count} `; });
}

function timeAgo(iso) {
  const diff = Date.now() - new Date(iso), mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now"; if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60); if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ── Chat ──────────────────────────────────────────────────────────────────────
const CHAT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function visibleChatMessages(messages) {
  const cutoff = Date.now() - CHAT_MAX_AGE_MS;
  const visible = [];
  let dropped = false;
  for (const m of messages || []) {
    const t = new Date(m.createdAt).getTime();
    if (!Number.isFinite(t) || t < cutoff) dropped = true;
    else visible.push(m);
  }
  return { visible, dropped };
}

async function loadChat() {
  try {
    const res = await fetch(`${API}/chat`);
    const data = await res.json();
    const { visible: messages, dropped } = visibleChatMessages(data.messages);
    const hasMore = !!data.hasMore && !dropped;
    if (dropped) chatReachedStart = true;
    // Initial chatMessages is [] — an all-hidden history must still render once.
    if (chatInitialized && JSON.stringify(messages) === JSON.stringify(chatMessages)) return;
    const wasAtBottom  = isChatAtBottom();
    const latestKnown  = chatMessages.length ? chatMessages[chatMessages.length - 1].createdAt : null;
    if (!chatInitialized) {
      // First load: badge messages that arrived since user last had chat open
      const missed = chatLastSeenAt ? messages.filter(m => m.createdAt > chatLastSeenAt).length : 0;
      if (missed > 0 && chatMinimized) {
        chatUnread = missed;
        const badge = document.getElementById("chatBadge");
        badge.textContent = missed;
        badge.style.display = "inline";
      }
      chatInitialized = true;
      if (olderMessages.length === 0) chatHasMore = hasMore;
    } else {
      // Subsequent polls: count genuinely new messages
      const newCount = latestKnown ? messages.filter(m => m.createdAt > latestKnown).length : 0;
      if (newCount > 0 && chatMinimized) {
        chatUnread += newCount;
        const badge = document.getElementById("chatBadge");
        badge.textContent = chatUnread;
        badge.style.display = "inline";
      }
      if (olderMessages.length === 0) chatHasMore = hasMore;
    }
    chatMessages = messages;
    renderChat();
    if (wasAtBottom) scrollChatToBottom();
  } catch (e) { console.error("Chat load failed:", e); }
}

async function loadEarlierChat() {
  if (chatLoadingEarlier || chatReachedStart) return;
  chatLoadingEarlier = true;
  const btn = document.querySelector(".load-earlier-btn");
  if (btn) btn.textContent = "Loading…";
  const oldest = olderMessages.length ? olderMessages[0].createdAt
                                      : chatMessages.length ? chatMessages[0].createdAt : null;
  if (!oldest) { chatLoadingEarlier = false; return; }
  try {
    const res = await fetch(`${API}/chat?before=${encodeURIComponent(oldest)}`);
    const data = await res.json();
    const { visible: messages, dropped } = visibleChatMessages(data.messages);
    const hasMore = !!data.hasMore && !dropped;
    const container = document.getElementById("chatMessages");
    const prevScrollHeight = container.scrollHeight;
    // Deduplicate by messageId then prepend
    const existingIds = new Set([...olderMessages, ...chatMessages].map(m => m.messageId));
    olderMessages = [...messages.filter(m => !existingIds.has(m.messageId)), ...olderMessages];
    chatHasMore = hasMore;
    if (!hasMore) chatReachedStart = true;
    renderChat();
    container.scrollTop = container.scrollHeight - prevScrollHeight;
  } catch (e) { console.error("Load earlier failed:", e); }
  finally { chatLoadingEarlier = false; }
}

function renderChat() {
  const container = document.getElementById("chatMessages");
  const seen    = new Set();
  const cutoff = Date.now() - CHAT_MAX_AGE_MS;
  const allMsgs = [...olderMessages, ...chatMessages]
    .filter(m => seen.has(m.messageId) ? false : (seen.add(m.messageId), true))
    .filter(m => {
      const t = new Date(m.createdAt).getTime();
      return Number.isFinite(t) && t >= cutoff;
    });

  const loadEarlierHtml = (chatHasMore && !chatReachedStart)
    ? `<button class="load-earlier-btn" onclick="loadEarlierChat()">Load earlier messages</button>`
    : "";

  if (!allMsgs.length) {
    container.innerHTML = loadEarlierHtml || '<div class="chat-empty">No messages yet. Say hi!</div>';
    return;
  }
  container.innerHTML = loadEarlierHtml + allMsgs.map(m => {
    const isOwn = auth?.username === m.username;
    const time  = formatChatTime(m.createdAt);
    return `<div class="chat-msg${isOwn ? " own" : ""}">
      ${!isOwn ? `<div class="chat-msg-name">${escHtml(m.username)}</div>` : ""}
      <div class="chat-bubble">${escHtml(m.text)}</div>
      <div class="chat-msg-time">${time}</div>
    </div>`;
  }).join("");
}

async function sendChatMessage() {
  if (!auth) { openAuthModal(); return; }
  const input = document.getElementById("chatInput");
  const text  = input.value.trim();
  if (!text) return;

  const btn = document.querySelector(".chat-send-btn");
  btn.disabled = true;
  input.value  = "";

  try {
    const res = await fetch(`${API}/chat`, {
      method:  "POST",
      headers: jsonHeaders(),
      body:    JSON.stringify({ text }),
    });
    const msg = await res.json();
    chatMessages.push(msg);
    renderChat();
    scrollChatToBottom();
  } catch (e) { console.error("Send failed:", e); input.value = text; }
  finally { btn.disabled = false; }
}

function toggleChat() {
  chatMinimized = !chatMinimized;
  localStorage.setItem("chatMinimized", chatMinimized);
  document.getElementById("chatPanel").classList.toggle("minimized", chatMinimized);
  document.getElementById("chatToggleBtn").textContent = chatMinimized ? "◀" : "▶";
  if (window.innerWidth > 900) {
    document.querySelector(".page-wrapper").style.marginRight = chatMinimized ? "0" : "310px";
  }
  const fab = document.getElementById("chatFab");
  if (fab) fab.style.display = chatMinimized ? "" : "none";
  if (!chatMinimized) {
    chatUnread = 0;
    document.getElementById("chatBadge").style.display = "none";
    const _allMsgs = [...olderMessages, ...chatMessages];
    if (_allMsgs.length) localStorage.setItem("chatLastSeenAt", _allMsgs[_allMsgs.length - 1].createdAt);
    setTimeout(scrollChatToBottom, 50);
  }
}

function isChatAtBottom() {
  const el = document.getElementById("chatMessages");
  if (!el) return true;
  return el.scrollHeight - el.scrollTop - el.clientHeight < 60;
}

function scrollChatToBottom() {
  const el = document.getElementById("chatMessages");
  if (el) el.scrollTop = el.scrollHeight;
}

function formatChatTime(iso) {
  const d    = new Date(iso);
  const now  = new Date();
  const diff = now - d;
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diff < 86400000 && sameDay) return time;
  return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + time;
}

document.getElementById("chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
});

// ── Sort ──────────────────────────────────────────────────────────────────────
function setSort(mode, el) {
  sortMode = mode;
  rankingsPage = 1;
  document.querySelectorAll(".tab").forEach(t => t.classList.remove("active")); el.classList.add("active");
  render();
}
function avgStars(m) {
  const vals = Object.values(m.ratings || {}).map(Number);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : -1;
}
function sorted() {
  const list = [...movies];
  if (sortMode === "score") return list.sort((a, b) => (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes));
  if (sortMode === "stars") return list.sort((a, b) => {
    const avgDiff = avgStars(b) - avgStars(a);
    if (avgDiff !== 0) return avgDiff;
    const aCount = Object.values(a.ratings || {}).length;
    const bCount = Object.values(b.ratings || {}).length;
    if (bCount !== aCount) return bCount - aCount;
    return new Date(b.addedAt) - new Date(a.addedAt);
  });
  return list.sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));
}
function onRankingsSearch() {
  rankingsFilter = document.getElementById("rankingsSearch").value.trim().toLowerCase();
  document.getElementById("rankingsSearchClear").style.display = rankingsFilter ? "" : "none";
  rankingsPage = 1;
  render();
}
function clearRankingsSearch() {
  rankingsFilter = "";
  document.getElementById("rankingsSearch").value = "";
  document.getElementById("rankingsSearchClear").style.display = "none";
  rankingsPage = 1;
  render();
}
function toggleRankFilter(type, checked) {
  if (type === "watched") rankingsHideWatched = checked;
  if (type === "queue")   rankingsHideQueue   = checked;
  if (type === "seen")    rankingsHideSeen    = checked;
  localStorage.setItem(`rankFilter_${type}`, checked ? "1" : "0");
  rankingsPage = 1;
  render();
}

// ── Card builder ──────────────────────────────────────────────────────────────
function buildCard(m, rank, mode, listId = null) {
  const s = m.upvotes - m.downvotes, cls = s > 0 ? "pos" : s < 0 ? "neg" : "zero";
  const title = (m.title || "").length > 50 ? m.title.slice(0, 50) + "…" : m.title;
  const hasImdb = !!m.imdbId, username = auth?.username;
  const hasVotedUp   = !!username && (m.upvoters   || []).includes(username);
  const hasVotedDown = !!username && (m.downvoters  || []).includes(username);
  const hasSeen      = !!username && (m.seenBy      || []).includes(username);
  const poster  = m.posterUrl ? `<img class="poster" src="${m.posterUrl}" alt="${escHtml(m.title)}" loading="lazy" />` : `<div class="poster-placeholder">🎬</div>`;
  const titleEl = hasImdb ? `<a class="movie-title imdb-link" href="https://www.imdb.com/title/${m.imdbId}/" target="_blank" rel="noopener">${escHtml(title)}</a>` : `<div class="movie-title">${escHtml(title)}</div>`;
  const metaParts = [m.year, m.runtime, m.imdbRating ? `<span class="imdb-badge">★ ${m.imdbRating}</span>` : null, `by ${escHtml(m.addedBy || "?")}`].filter(Boolean).join(" · ");

  const collectionBadges = (mode === "nominations" || mode === "list") ? [
    queueIds.includes(m.movieId)   ? `<span class="collection-badge badge-queue">In Queue</span>`         : "",
    watchedIds.includes(m.movieId) ? `<span class="collection-badge badge-watched">${formatWatchedDateShort(watchedDates[m.movieId]) ? `Watched ${formatWatchedDateShort(watchedDates[m.movieId])}` : "Theater Watched"}</span>` : "",
  ].filter(Boolean).join("") : "";
  const badgesEl = collectionBadges ? `<div class="collection-badges">${collectionBadges}</div>` : "";

  const upNames   = (m.upvoters   || []).map(u => u === username ? "you" : u);
  const downNames = (m.downvoters || []).map(u => u === username ? "you" : u);
  const seenNames = (m.seenBy     || []).map(u => u === username ? "you" : u);

  const count = cardComments[m.movieId]?.length, countStr = count !== undefined ? `${count} ` : "", expanded = expandedCards.has(m.movieId);
  const commentsToggle = `<button class="comments-toggle-btn" data-movie-id="${m.movieId}" onclick="toggleComments('${m.movieId}')">💬 <span id="comment-count-${m.movieId}">${countStr}</span>comment${count !== 1 ? "s" : ""} ${expanded ? "▲" : "▼"}</button>`;
  const commentsSection = expanded ? `<div class="comments-section" id="comments-section-${m.movieId}"><div class="comments-loading">Loading...</div></div>` : "";

  const footerContent = [
    upNames.length   ? `<span class="voter-names up">▲ ${upNames.join(", ")}</span>`     : "",
    downNames.length ? `<span class="voter-names down">▼ ${downNames.join(", ")}</span>` : "",
    seenNames.length ? `<span class="voter-names seen">👁 ${seenNames.join(", ")}</span>` : "",
  ].filter(Boolean).join("");

  const watchedDateRow = mode === "watched" ? (() => {
    const isEditing = editingWatchedDate === m.movieId;
    if (isEditing) {
      return `<div class="watched-date-row">
        <input type="date" id="watchedDateInput-${m.movieId}" class="watched-date-input" value="${watchedDateToInputValue(watchedDates[m.movieId])}" />
        <button class="watched-date-save" onclick="saveWatchedDate('${m.movieId}')">Save</button>
        <button class="watched-date-cancel" onclick="cancelEditWatchedDate()">✕</button>
      </div>`;
    }
    const dateStr = formatWatchedDate(watchedDates[m.movieId]);
    return `<div class="watched-date-row">
      <span class="watched-date-text">Watched${dateStr ? ` ${dateStr}` : ""}</span>
      ${auth ? `<button class="watched-date-edit" onclick="startEditWatchedDate('${m.movieId}')" title="Edit watched date">✏</button>` : ""}
    </div>`;
  })() : "";

  const isNowWatching = mode === "queue" && nowWatching.has(m.movieId);

  // ── Star rating row ──
  const ratings     = m.ratings || {};
  const ratingVals  = Object.values(ratings).map(Number);
  const avgRating   = ratingVals.length ? ratingVals.reduce((a, b) => a + b, 0) / ratingVals.length : null;
  const myRating    = auth?.username !== undefined ? ratings[auth.username] : undefined;
  const hasMyRating = myRating !== undefined;
  const starPath    = "M12 2 L14.59 8.41 L22 9.27 L16.91 14.22 L18.36 21.56 L12 18.1 L5.64 21.56 L7.09 14.22 L2 9.27 L9.41 8.41 Z";

  // Zero star uses inline SVG <text> for pixel-perfect centering (centroid of this star path ≈ y=12.7)
  const zeroStar = `<button class="rating-zero-btn${hasMyRating && myRating === 0 ? " active" : ""}" onclick="rateMovie('${m.movieId}',0)" title="Rate 0 stars">
    <svg class="star-svg" viewBox="0 0 24 24">
      <path class="zero-path" d="${starPath}"/>
      <text class="zero-text" x="12" y="12.7" text-anchor="middle" dominant-baseline="central">0</text>
    </svg>
  </button>`;

  const fiveStars = [1,2,3,4,5].map(n =>
    `<button class="rating-star-btn${hasMyRating && myRating >= n ? " filled" : ""}" data-movie="${m.movieId}" data-val="${n}"
      onmouseenter="onStarHover('${m.movieId}',${n})" onmouseleave="onStarLeave('${m.movieId}')"
      onclick="rateMovie('${m.movieId}',${n})" title="${n} star${n!==1?"s":""}">
      <svg class="star-svg" viewBox="0 0 24 24"><path class="star-path" d="${starPath}"/></svg>
    </button>`
  ).join("");

  const ratingCount = ratingVals.length;
  const avgBtn = ratingCount
    ? `<button class="rating-avg-btn" data-movie="${m.movieId}" onclick="openRatingTooltip('${m.movieId}',this)" title="See all ratings">${avgRating.toFixed(1)}<sup class="rating-sup">${ratingCount}</sup></button>`
    : `<span class="rating-avg-btn rating-avg-none">—</span>`;
  const voteRatingRow = `<div class="vote-rating-row" data-movie="${m.movieId}">
    ${avgBtn}
    ${zeroStar}
    <span class="rating-sep"></span>
    <div class="rating-stars-group" data-movie="${m.movieId}">${fiveStars}</div>
  </div>`;

  // Right-side button(s)
  let sideBtn = "";
  if (mode === "nominations") {
    sideBtn = `<button class="queue-side-btn" data-movie-id="${m.movieId}" onclick="toggleListDropdown('${m.movieId}', this)" title="Add to list">
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
        <line x1="1" y1="3.5" x2="10" y2="3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="1" y1="7.5" x2="10" y2="7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="1" y1="11.5" x2="6" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="10" y1="9.5" x2="10" y2="13.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="8" y1="11.5" x2="12" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    </button>`;
  } else if (mode === "queue") {
    sideBtn = `<div class="queue-side-panel">
      <button class="queue-action-btn now-watching-btn${isNowWatching ? " active" : ""}" onclick="toggleNowWatching('${m.movieId}')" title="Now Watching">Now<br>Watching</button>
      <button class="queue-action-btn move-watched-btn" onclick="moveToWatched('${m.movieId}')" title="Move to Watched">Move to<br>Watched</button>
      <button class="queue-action-btn remove-queue-btn" onclick="removeFromQueue('${m.movieId}')" title="Remove from Queue">
        <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
          <line x1="1" y1="3.5" x2="10" y2="3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="1" y1="7.5" x2="10" y2="7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="1" y1="11.5" x2="6" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="9" y1="11.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </button>
    </div>`;
  } else if (mode === "list" && listId) {
    sideBtn = `<button class="queue-side-btn remove" onclick="removeMovieFromList('${listId}','${m.movieId}')" title="Remove from List">
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
        <line x1="1" y1="3.5" x2="10" y2="3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="1" y1="7.5" x2="10" y2="7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="1" y1="11.5" x2="6" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="9" y1="11.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    </button>`;
  } else if (mode === "watched") {
    sideBtn = `<button class="queue-side-btn remove" onclick="removeFromWatched('${m.movieId}')" title="Remove from Watched">
      <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
        <line x1="1" y1="3.5" x2="10" y2="3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="1" y1="7.5" x2="10" y2="7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="1" y1="11.5" x2="6" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="9" y1="11.5" x2="14" y2="11.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    </button>`;
  }

  const dragHandle = (mode === "queue")
    ? `<div class="drag-handle"><svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="3" r="1.5"/><circle cx="7" cy="3" r="1.5"/><circle cx="3" cy="8" r="1.5"/><circle cx="7" cy="8" r="1.5"/><circle cx="3" cy="13" r="1.5"/><circle cx="7" cy="13" r="1.5"/></svg></div>`
    : (mode === "list")
    ? `<div class="drag-handle"><svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="3" r="1.5"/><circle cx="7" cy="3" r="1.5"/><circle cx="3" cy="8" r="1.5"/><circle cx="7" cy="8" r="1.5"/><circle cx="3" cy="13" r="1.5"/><circle cx="7" cy="13" r="1.5"/></svg></div>`
    : "";

  const cardInner = `
    ${mode === "nominations" ? `<button class="delete-btn-corner" onclick="deleteMovie('${m.movieId}')" title="Remove">✕</button>` : ""}
    ${badgesEl}
    <div class="card-main">
      ${rank != null ? `<span class="rank">${rank}</span>` : ""}
      ${poster}
      <div class="movie-info">${titleEl}<div class="movie-meta">${metaParts}</div></div>
      <div class="vote-area">
        <div class="vote-buttons">
          <button class="vote-btn down${hasVotedDown ? " active" : ""}" onclick="vote('${m.movieId}',-1)" title="Thumbs down">▼</button>
          <span class="score ${cls}">${s > 0 ? "+" : ""}${s}</span>
          <button class="vote-btn up${hasVotedUp ? " active" : ""}" onclick="vote('${m.movieId}',1)" title="Thumbs up">▲</button>
          <button class="vote-btn seen-vote-btn${hasSeen ? " active" : ""}" onclick="toggleSeen('${m.movieId}')" title="${hasSeen ? "Unmark as seen" : "Mark as seen"}">👁</button>
        </div>
        ${voteRatingRow}
      </div>
    </div>
    <div class="card-footer">
      ${watchedDateRow}
      ${footerContent}
      <div class="comments-toggle-row">${commentsToggle}</div>
    </div>
    ${commentsSection}`;

  const cardEl = `<div class="movie-card${hasImdb ? " has-imdb" : ""}${isNowWatching ? " now-watching" : ""}"><div class="card-content">${cardInner}</div>${sideBtn}</div>`;

  if (mode === "queue") {
    return `<div class="queue-card-wrapper" data-id="${m.movieId}" draggable="true"
        ondragstart="onDragStart(event,'${m.movieId}')" ondragover="onDragOver(event,'${m.movieId}')"
        ondrop="onDrop(event,'${m.movieId}')" ondragend="onDragEnd()">
      ${dragHandle}${cardEl}
    </div>`;
  }
  if (mode === "list" && listId) {
    return `<div class="list-movie-wrapper queue-card-wrapper" data-id="${m.movieId}" data-list="${listId}" draggable="true"
        ondragstart="onListMovieDragStart(event,'${listId}','${m.movieId}')"
        ondragover="onListMovieDragOver(event,'${listId}','${m.movieId}')"
        ondrop="onListMovieDrop(event,'${listId}','${m.movieId}')"
        ondragend="onListMovieDragEnd()">
      ${dragHandle}${cardEl}
    </div>`;
  }
  return cardEl;
}

// ── Watched date helpers ──────────────────────────────────────────────────────
function formatWatchedDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function formatWatchedDateShort(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function watchedDateToInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
function startEditWatchedDate(movieId) {
  editingWatchedDate = movieId;
  render();
  setTimeout(() => document.getElementById(`watchedDateInput-${movieId}`)?.focus(), 50);
}
function cancelEditWatchedDate() {
  editingWatchedDate = null;
  render();
}
async function saveWatchedDate(movieId) {
  const input = document.getElementById(`watchedDateInput-${movieId}`);
  if (!input?.value) return;
  // Parse the date input as local midnight, convert to ISO
  const [y, mo, d] = input.value.split("-").map(Number);
  const watchedAt = new Date(y, mo - 1, d).toISOString();
  watchedDates = { ...watchedDates, [movieId]: watchedAt };
  editingWatchedDate = null;
  render();
  try { await fetch(`${API}/watched/${movieId}`, { method: "PUT", headers: jsonHeaders(), body: JSON.stringify({ watchedAt }) }); }
  catch (e) { console.error("Failed to update watched date:", e); }
}

// ── Render ────────────────────────────────────────────────────────────────────
function render() {
  updateAuthUI();
  if (activeTab === "nominations") renderRankings();
  else if (activeTab === "queue") renderQueue();
  else if (activeTab === "watched") renderWatched();
  else renderListsTab();
}

function renderWatched() {
  const list = document.getElementById("movieList");
  if (!watchedIds.length) {
    list.innerHTML = '<div class="empty">Nothing watched yet — move movies here from the Queue!</div>';
    return;
  }
  const watchedMovies = watchedIds
    .map(id => movies.find(m => m.movieId === id))
    .filter(Boolean)
    .sort((a, b) => {
      const da = watchedDates[a.movieId] || "";
      const db = watchedDates[b.movieId] || "";
      return db.localeCompare(da);
    });
  list.innerHTML = watchedMovies.map(m => buildCard(m, null, "watched")).join("");
  reattachComments();
}

function renderRankings() {
  const list  = document.getElementById("movieList");
  const all   = sorted()
    .filter(m => !rankingsFilter      || (m.title || "").toLowerCase().includes(rankingsFilter))
    .filter(m => !rankingsHideWatched || !watchedIds.includes(m.movieId))
    .filter(m => !rankingsHideQueue   || !queueIds.includes(m.movieId))
    .filter(m => !rankingsHideSeen    || !(m.seenBy || []).includes(auth?.username));
  const total = all.length;
  const pages = Math.ceil(total / PAGE_SIZE);

  rankingsPage  = Math.min(rankingsPage, Math.max(1, pages));
  const start   = (rankingsPage - 1) * PAGE_SIZE;
  const items   = all.slice(start, start + PAGE_SIZE);

  if (!items.length) {
    list.innerHTML = rankingsFilter
      ? `<div class="empty">No movies match "${escHtml(rankingsFilter)}"</div>`
      : '<div class="empty">No movies yet — sign in and suggest one!</div>';
    return;
  }

  list.innerHTML = items.map((m, i) => buildCard(m, start + i + 1, "nominations")).join("")
    + (pages > 1 ? buildPagination(rankingsPage, pages) : "");
  reattachComments();
}

function renderQueue() {
  const list = document.getElementById("movieList");
  if (!queueIds.length) { list.innerHTML = '<div class="empty">The queue is empty — add movies from Nominations!</div>'; return; }
  const queueMovies = queueIds.map(id => movies.find(m => m.movieId === id)).filter(Boolean);
  list.innerHTML = queueMovies.map((m, i) => buildCard(m, i + 1, "queue")).join("");
  reattachComments();
}

function orderedLists() {
  const byId = Object.fromEntries(lists.map(l => [l.listId, l]));
  return [
    ...listOrder.map(id => byId[id]).filter(Boolean),
    ...lists.filter(l => !listOrder.includes(l.listId)),
  ];
}

function renderListsTab() {
  const container = document.getElementById("movieList");
  const ordered   = orderedLists();

  const newListBtn = auth ? `<button class="new-list-btn" onclick="openCreateListModal(null)">+ New list</button>` : "";

  if (!ordered.length) {
    container.innerHTML = `<div class="empty">No lists yet.</div>${newListBtn}`;
    return;
  }

  container.innerHTML = newListBtn + ordered.map(l => renderListPanel(l)).join("");
  reattachComments();
}

function renderListPanel(l) {
  const isExpanded = expandedLists.has(l.listId);
  const isEditing  = editingListId === l.listId;
  const movieCount = (l.movieIds || []).length;

  const posterMovies = !isEditing
    ? (l.movieIds || []).map(id => movies.find(m => m.movieId === id)).filter(m => m?.posterUrl).slice(0, 10)
    : [];
  const posterStrip = posterMovies.length
    ? `<div class="list-poster-strip">${posterMovies.map(m =>
        `<img class="list-poster-thumb" src="${escHtml(m.posterUrl)}" alt="" loading="lazy" />`
      ).join("")}</div>`
    : "";

  const headerContent = isEditing ? `
    <div class="list-edit-form">
      <input id="edit-list-title-${l.listId}" class="list-title-input" value="${escHtml(l.title)}" placeholder="List name" maxlength="60" />
      <textarea id="edit-list-desc-${l.listId}" class="list-desc-input" placeholder="Description (optional)">${escHtml(l.description || "")}</textarea>
      <div class="list-edit-actions">
        <button class="list-save-btn" onclick="saveEditList('${l.listId}')">Save</button>
        <button class="list-cancel-btn" onclick="cancelEditList()">Cancel</button>
      </div>
    </div>` : `
    <div class="list-header-info" onclick="toggleListExpanded('${l.listId}')">
      <div class="list-title-row">
        <span class="list-title-text">${escHtml(l.title)}</span>
        <span class="list-count">${movieCount} film${movieCount !== 1 ? "s" : ""}</span>
      </div>
      ${l.description ? `<div class="list-desc-text" title="${escHtml(l.description)}">${escHtml(l.description)}</div>` : ""}
      <div class="list-creator">by ${escHtml(l.createdBy)}</div>
    </div>
    ${posterStrip}
    <div class="list-header-actions">
      ${auth ? `<button class="list-action-btn" onclick="event.stopPropagation(); startEditList('${l.listId}')" title="Edit">✏️</button>
               <button class="list-action-btn danger" onclick="event.stopPropagation(); deleteList('${l.listId}')" title="Delete">🗑</button>
               <button class="list-action-btn list-add-btn" onclick="event.stopPropagation(); openListAddSearch('${l.listId}')" title="Add movie">+</button>` : ""}
      <button class="list-expand-btn" onclick="toggleListExpanded('${l.listId}')">${isExpanded ? "▲" : "▼"}</button>
    </div>`;

  const inlineSearch = auth && listAddSearchOpen === l.listId ? `
    <div class="list-add-search">
      <div class="list-add-search-wrap">
        <input type="text" id="listAddInput-${l.listId}" class="list-add-search-input"
          placeholder="Search OMDB…" autocomplete="off"
          oninput="onListAddSearch('${l.listId}', this.value)"
          onblur="setTimeout(() => { const r = document.getElementById('listAddResults-${l.listId}'); if(r) r.innerHTML=''; }, 150)" />
        <div class="list-add-results" id="listAddResults-${l.listId}"></div>
      </div>
      <button class="list-cancel-btn" onclick="closeListAddSearch()">Cancel</button>
    </div>` : "";

  const body = isExpanded ? `
    <div class="list-body">
      ${inlineSearch}
      ${movieCount === 0
        ? `<div class="empty" style="padding:1rem">No movies in this list yet.</div>`
        : (l.movieIds || []).map((mid, i) => {
            const movie = movies.find(m => m.movieId === mid);
            return movie ? buildCard(movie, i + 1, "list", l.listId) : "";
          }).join("")
      }
    </div>` : "";

  return `<div class="list-panel" data-list-id="${l.listId}"
      draggable="true"
      ondragstart="onListDragStart(event,'${l.listId}')"
      ondragover="onListDragOver(event,'${l.listId}')"
      ondrop="onListDrop(event,'${l.listId}')"
      ondragend="onListDragEnd()">
    <div class="list-header${isEditing ? " editing" : ""}">
      <div class="list-drag-grip" title="Drag to reorder" onclick="event.stopPropagation()">
        <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor"><circle cx="3" cy="3" r="1.5"/><circle cx="7" cy="3" r="1.5"/><circle cx="3" cy="8" r="1.5"/><circle cx="7" cy="8" r="1.5"/><circle cx="3" cy="13" r="1.5"/><circle cx="7" cy="13" r="1.5"/></svg>
      </div>
      ${headerContent}
    </div>
    ${body}
  </div>`;
}

function reattachComments() {
  expandedCards.forEach(movieId => {
    if (cardComments[movieId] !== undefined) renderCommentsSection(movieId);
    else fetchComments(movieId);
  });
}

// ── Load & Poll ───────────────────────────────────────────────────────────────
async function loadMovies() {
  try {
    const res = await fetch(`${API}/movies`);
    let data  = await res.json();
    data = data.filter(m => !pendingDeletes.has(m.movieId));
    data = data.map(m => (pendingVotes.has(m.movieId) || pendingSeen.has(m.movieId)) ? (movies.find(l => l.movieId === m.movieId) || m) : m);
    if (JSON.stringify(data) !== JSON.stringify(movies)) { movies = data; render(); }
  } catch (e) { document.getElementById("movieList").innerHTML = '<div class="empty">Could not load movies. Try refreshing.</div>'; }
}
async function loadNowWatching() {
  try {
    const res  = await fetch(`${API}/nowwatching`);
    const data = await res.json();
    const ids  = data.movieIds || [];
    const changed = ids.length !== nowWatching.size || ids.some(id => !nowWatching.has(id));
    if (changed) {
      nowWatching.clear();
      ids.forEach(id => nowWatching.add(id));
      render();
    }
  } catch (e) { console.error("Failed to load now-watching:", e); }
}
async function loadQueue() {
  try {
    const res = await fetch(`${API}/queue`), data = await res.json();
    const ids = data.movieIds || [];
    if (!pendingQueue.size && JSON.stringify(ids) !== JSON.stringify(queueIds)) { queueIds = ids; render(); }
  } catch (e) { console.error("Failed to load queue:", e); }
}
async function loadLists() {
  try {
    const res  = await fetch(`${API}/lists`), data = await res.json();
    if (JSON.stringify(data.lists) !== JSON.stringify(lists)) { lists = data.lists || []; listOrder = data.listOrder || []; render(); }
  } catch (e) { console.error("Failed to load lists:", e); }
}
async function loadWatched() {
  try {
    const res = await fetch(`${API}/watched`), data = await res.json();
    const ids   = data.movieIds    || [];
    const dates = data.watchedDates || {};
    if (JSON.stringify(ids) !== JSON.stringify(watchedIds) || JSON.stringify(dates) !== JSON.stringify(watchedDates)) {
      watchedIds   = ids;
      watchedDates = dates;
      render();
    }
  } catch (e) { console.error("Failed to load watched:", e); }
}
async function loadAll() {
  const tasks = [loadMovies(), loadQueue(), loadNowWatching(), loadLists(), loadWatched(), loadChat()];
  if (isAdminSession()) tasks.push(loadAdminData());
  await Promise.all(tasks);
  movies.forEach(m => { if (cardComments[m.movieId] === undefined) fetchComments(m.movieId); });
}
function startPolling() {
  let interval = setInterval(loadAll, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearInterval(interval);
    else { loadAll(); interval = setInterval(loadAll, 5000); }
  });
}

function escHtml(str = "") {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
}

function buildPagination(current, total) {
  const btn = (label, page, disabled = false, active = false) =>
    `<button class="page-btn${active ? " active" : ""}" ${disabled ? "disabled" : `onclick="goToPage(${page})"`}>${label}</button>`;

  let nums = "";
  for (let i = 1; i <= total; i++) {
    if (i === 1 || i === total || (i >= current - 2 && i <= current + 2)) {
      nums += btn(i, i, false, i === current);
    } else if (i === current - 3 || i === current + 3) {
      nums += `<span class="page-ellipsis">…</span>`;
    }
  }

  return `<div class="pagination">
    ${btn("← Prev", current - 1, current === 1)}
    ${nums}
    ${btn("Next →", current + 1, current === total)}
  </div>`;
}

function goToPage(page) {
  rankingsPage = page;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

updateAuthUI();
initTouchDrag();

// Restore filter checkbox states from localStorage
if (rankingsHideQueue)   document.getElementById("hideQueueCheck").checked   = true;
if (rankingsHideWatched) document.getElementById("hideWatchedCheck").checked = true;
if (rankingsHideSeen)    document.getElementById("hideSeenCheck").checked    = true;

// Apply ?tab= on initial load only (does not update on navigation)
const _initialTab = new URLSearchParams(window.location.search).get("tab");
if (["nominations", "queue", "watched", "lists"].includes(_initialTab)) switchTab(_initialTab);

// Apply saved chat state on load
if (chatMinimized) {
  document.getElementById("chatPanel").classList.add("minimized");
  document.getElementById("chatToggleBtn").textContent = "◀";
  if (window.innerWidth > 900) {
    document.querySelector(".page-wrapper").style.marginRight = "0";
  }
}

loadAll().then(() => {
  startPolling();
  if (!chatMinimized) {
    const _allMsgs = [...olderMessages, ...chatMessages];
    if (_allMsgs.length) localStorage.setItem("chatLastSeenAt", _allMsgs[_allMsgs.length - 1].createdAt);
    scrollChatToBottom();
  }
});
