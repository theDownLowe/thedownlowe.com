/* thedownlowe.com home: directory of everything hosted here.
 * Edit SECTIONS below to add or change links. Everything (markup, styles,
 * background animation) is generated from this file.
 * Effects (constellation background, cursor spotlight, 3D tilt) are written
 * from scratch in the spirit of vanilla-tilt.js and particles.js. */
(() => {
  'use strict';

  const SECTIONS = [
    {
      title: 'Play & Browse',
      items: [
        { name: 'Movie Lounge', path: '/movies/', icon: '🎬', hue: 335,
          desc: "Laylee's movie lists, search and watch picks." },
        { name: 'Game Companion', path: '/game-companion/', icon: '🎲', hue: 265,
          desc: 'Score keepers and helpers for board game night.' },
        { name: 'Terraforming Mars', path: '/game-companion/terraforming-mars/', icon: '🪐', hue: 15,
          desc: 'Track resources, production and generations.' },
        { name: "Jaxon's Treasures", path: '/jaxons-treasures/', icon: '💎', hue: 185,
          desc: 'A treasure chest of Jaxon’s finds.' },
      ],
    },
    {
      title: 'Servers',
      items: [
        { name: 'GT: New Horizons', path: '/servers/minecraft-gtnh/', icon: '⛏️', hue: 135, status: 'gtnh',
          desc: 'Start, stop and check the Minecraft server.' },
        { name: 'Perforce', path: '/servers/perforce-controller/', icon: '🗄️', hue: 210, status: 'p4',
          desc: 'Spin up the Perforce server on demand.' },
      ],
    },
  ];

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- styles ---------- */
  const css = `
  :root { color-scheme: dark; --bg:#07080d; --text:#e9ecf5; --muted:#8a93a8; --line:rgba(255,255,255,.09); }
  * { box-sizing: border-box; }
  html { background: var(--bg); }
  body { margin:0; min-height:100vh; color:var(--text); overflow-x:hidden;
         font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  #bg { position:fixed; inset:0; width:100%; height:100%; z-index:0; }
  .aurora { position:fixed; inset:-20%; z-index:0; pointer-events:none; filter:blur(80px); opacity:.55;
            background:
              radial-gradient(40% 35% at 20% 25%, hsl(265 90% 45% / .55), transparent 70%),
              radial-gradient(35% 35% at 80% 20%, hsl(190 90% 45% / .40), transparent 70%),
              radial-gradient(40% 40% at 60% 85%, hsl(335 85% 50% / .35), transparent 70%);
            animation: drift 28s ease-in-out infinite alternate; }
  @keyframes drift { to { transform: translate3d(3%, -4%, 0) rotate(6deg) scale(1.08); } }
  main { position:relative; z-index:1; max-width:1040px; margin:0 auto; padding:9vh 20px 64px; }
  header { text-align:center; margin-bottom:40px; }
  h1 { margin:18px 0 8px; font-size:clamp(2.4rem,7vw,4.6rem); line-height:1.05; letter-spacing:-.03em; font-weight:800; }
  h1 .grad { background:linear-gradient(100deg,#a78bfa,#38bdf8 45%,#f472b6 90%); background-size:200% 100%;
             -webkit-background-clip:text; background-clip:text; color:transparent; animation:shine 8s linear infinite; }
  @keyframes shine { to { background-position:-200% 0; } }
  .search { position:relative; max-width:440px; margin:28px auto 0; }
  .search input { width:100%; font:inherit; color:var(--text); padding:13px 46px 13px 44px; border-radius:14px;
                  border:1px solid var(--line); background:rgba(255,255,255,.04); backdrop-filter:blur(10px);
                  outline:none; transition:border-color .2s, box-shadow .2s; }
  .search input:focus { border-color:rgba(167,139,250,.6); box-shadow:0 0 0 4px rgba(167,139,250,.15); }
  .search svg { position:absolute; left:15px; top:50%; translate:0 -50%; width:18px; height:18px; color:var(--muted); pointer-events:none; }
  .search kbd { position:absolute; right:12px; top:50%; translate:0 -50%; font:12px ui-monospace,Consolas,monospace;
                color:var(--muted); border:1px solid var(--line); border-radius:6px; padding:1px 7px; background:rgba(0,0,0,.25); }
  section { margin-top:36px; }
  section h2 { display:flex; align-items:center; gap:12px; margin:0 0 14px; font-size:.78rem; font-weight:600;
               letter-spacing:.14em; text-transform:uppercase; color:var(--muted); }
  section h2::after { content:""; flex:1; order:0; height:1px; background:linear-gradient(90deg,var(--line),transparent); }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:16px; perspective:1000px; }
  .card { --h:265; --mx:50%; --my:50%; position:relative; display:flex; flex-direction:column; gap:10px; padding:20px;
          min-height:150px; border-radius:18px; text-decoration:none; color:inherit; isolation:isolate;
          background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.02));
          border:1px solid var(--line); backdrop-filter:blur(14px); transform-style:preserve-3d;
          transition:transform .25s ease-out, border-color .25s, opacity .3s, filter .3s;
          opacity:0; translate:0 14px; animation:rise .6s cubic-bezier(.2,.8,.2,1) forwards; animation-delay:var(--d,0ms); }
  @keyframes rise { to { opacity:1; translate:0 0; } }
  .card::before { content:""; position:absolute; inset:0; border-radius:inherit; z-index:-1; opacity:0; transition:opacity .3s;
                  background:radial-gradient(260px circle at var(--mx) var(--my), hsl(var(--h) 95% 65% / .22), transparent 65%); }
  .card::after { content:""; position:absolute; inset:-1px; border-radius:inherit; z-index:-1; opacity:0; transition:opacity .3s; padding:1px;
                 background:radial-gradient(180px circle at var(--mx) var(--my), hsl(var(--h) 95% 70% / .95), transparent 70%);
                 -webkit-mask:linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
                 -webkit-mask-composite:xor; mask-composite:exclude; }
  .card:hover::before, .card:hover::after, .card:focus-visible::before, .card:focus-visible::after { opacity:1; }
  .card:focus-visible { outline:2px solid hsl(var(--h) 95% 70%); outline-offset:3px; }
  .icon { width:46px; height:46px; display:grid; place-items:center; font-size:24px; border-radius:13px;
          background:hsl(var(--h) 80% 55% / .16); border:1px solid hsl(var(--h) 80% 65% / .35);
          transform:translateZ(30px); }
  .card h3 { margin:2px 0 0; font-size:1.1rem; font-weight:650; transform:translateZ(20px); }
  .card p { margin:0; color:var(--muted); font-size:.9rem; flex:1; transform:translateZ(10px); }
  .path { display:flex; justify-content:space-between; align-items:center; font:12px ui-monospace,Consolas,monospace; color:var(--muted); }
  .arrow { transition:transform .25s, color .25s; }
  .card:hover .arrow, .card:focus-visible .arrow { transform:translateX(4px); color:hsl(var(--h) 95% 75%); }
  .tools { order:1; display:flex; align-items:center; gap:10px; margin-left:auto; text-transform:none; letter-spacing:0; font-weight:500; }
  .tools .when { font-size:.78rem; color:var(--muted); font-variant-numeric:tabular-nums; }
  .tools button { display:inline-flex; align-items:center; gap:7px; font:inherit; font-size:.8rem; font-weight:600; color:var(--text);
                  padding:6px 12px; border-radius:10px; cursor:pointer; border:1px solid var(--line);
                  background:rgba(255,255,255,.05); transition:border-color .2s, background .2s; }
  .tools button:hover:not(:disabled) { border-color:rgba(167,139,250,.6); background:rgba(167,139,250,.12); }
  .tools button:focus-visible { outline:2px solid #a78bfa; outline-offset:2px; }
  .tools button:disabled { cursor:progress; opacity:.7; }
  .tools svg { width:14px; height:14px; }
  .tools button[aria-busy="true"] svg { animation:spin .8s linear infinite; }
  @keyframes spin { to { rotate:360deg; } }
  @media (max-width:560px) { .tools .when { display:none; } }
  /* live server tiles */
  .card.live { cursor:pointer; }
  .card .stretch { position:absolute; inset:0; border-radius:inherit; z-index:1; }
  .card .stretch:focus-visible { outline:2px solid hsl(var(--h) 95% 70%); outline-offset:3px; }
  /* clicks fall through the content to the stretched link; only controls stay interactive */
  .card.live > *:not(.stretch) { pointer-events:none; }
  .card.live :is(.actions, .actions *, .unlockform, .unlockform *, .amsg) { pointer-events:auto; }
  .statusbar { --t:138,148,168; position:relative; z-index:2; display:flex; align-items:center; justify-content:space-between; gap:12px;
               padding:10px 10px 10px 14px; border-radius:12px; background:rgba(0,0,0,.28);
               border:1px solid rgb(var(--t) / .28); border-left:3px solid rgb(var(--t) / .9);
               transform:translateZ(20px); transition:border-color .3s; }
  .statusbar:has([data-tone="online"]) { --t:74,222,128; }
  .statusbar:has([data-tone="busy"]), .statusbar:has([data-tone="checking"]) { --t:251,191,36; }
  .statusbar:has([data-tone="checking"]) { --t:138,148,168; }
  .statusbar:has([data-tone="unknown"]) { --t:248,113,113; }
  .sinfo { min-width:0; }
  .pill { display:flex; align-items:center; gap:8px; font-size:.92rem; font-weight:650; line-height:1.3; color:rgb(var(--t)); }
  .pill i { width:9px; height:9px; border-radius:50%; background:currentColor; flex:none; }
  .pill[data-tone="online"] i { box-shadow:0 0 8px currentColor; }
  .pill[data-tone="busy"] i, .pill[data-tone="checking"] i { animation:pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity:.3; } }
  .sdetail { margin:1px 0 0 17px !important; min-height:1.2em; font-size:.78rem !important; line-height:1.3; color:var(--muted) !important;
             overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .actions { display:flex; flex:none; }
  .actions button { font:inherit; font-size:.82rem; font-weight:650; cursor:pointer; padding:7px 14px; border-radius:9px;
                    color:var(--text); border:1px solid var(--line); background:rgba(255,255,255,.06);
                    transition:background .2s, border-color .2s, opacity .2s; }
  .actions button[hidden] { display:none; }
  .actions button.ghost { padding:6px 11px; font-weight:550; color:var(--muted); background:transparent; }
  .actions button.ghost:hover { color:var(--text); border-color:rgba(255,255,255,.28); }
  .actions button[data-mode="start"] { background:rgb(74 222 128 / .14); border-color:rgb(74 222 128 / .45); color:#86efac; }
  .actions button[data-mode="start"]:hover:not(:disabled) { background:rgb(74 222 128 / .26); }
  .actions button[data-mode="stop"] { background:rgb(248 113 113 / .12); border-color:rgb(248 113 113 / .4); color:#fca5a5; }
  .actions button[data-mode="stop"]:hover:not(:disabled) { background:rgb(248 113 113 / .24); }
  .actions button:focus-visible, .unlockform :is(input,button):focus-visible { outline:2px solid #fff; outline-offset:2px; }
  .actions button:disabled { opacity:.55; cursor:default; }
  .actions button[aria-busy="true"] { cursor:progress; }
  .unlockform { position:relative; z-index:2; display:flex; gap:8px; transform:translateZ(20px); }
  .unlockform[hidden] { display:none; }
  .unlockform input { flex:1; min-width:0; font:inherit; font-size:.85rem; color:var(--text); padding:7px 10px; border-radius:9px;
                      border:1px solid var(--line); background:rgba(0,0,0,.3); }
  .unlockform button { font:inherit; font-size:.82rem; font-weight:650; color:var(--text); padding:7px 12px; border-radius:9px; cursor:pointer;
                       border:1px solid var(--line); background:rgba(255,255,255,.08); }
  .amsg { flex:none; position:relative; z-index:2; margin:0 !important; font-size:.78rem !important; color:var(--muted) !important; transform:translateZ(20px); }
  .amsg:empty { display:none; }
  .amsg[data-kind="err"] { color:#fca5a5 !important; }  .card.hide { display:none; }
  .empty { display:none; text-align:center; color:var(--muted); margin-top:48px; }
  .empty.show { display:block; }
  footer { position:relative; z-index:1; text-align:center; padding:0 20px 36px; color:var(--muted); font-size:.8rem; }
  @media (prefers-reduced-motion: reduce) {
    .aurora, h1 .grad, .pill i, .tools svg { animation:none !important; }
    .card { animation:none; opacity:1; translate:0 0; transition:border-color .2s; }
  }`;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);

  /* ---------- tiny DOM helper ---------- */
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };

  /* ---------- background canvases ---------- */
  document.body.append(el('div', { className: 'aurora', ariaHidden: 'true' }));
  const canvas = el('canvas', { id: 'bg', ariaHidden: 'true' });
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const pointer = { x: -9999, y: -9999 };
  let W = 0, H = 0, dpr = 1, nodes = [];

  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.min(110, Math.round((W * H) / 14000));
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      r: Math.random() * 1.4 + .5,
    }));
  };

  const LINK = 130, REACH = 180;
  const frame = () => {
    ctx.clearRect(0, 0, W, H);
    for (const n of nodes) {
      n.x += n.vx; n.y += n.vy;
      if (n.x < 0 || n.x > W) n.vx *= -1;
      if (n.y < 0 || n.y > H) n.vy *= -1;
      const dx = n.x - pointer.x, dy = n.y - pointer.y, d = Math.hypot(dx, dy);
      if (d < REACH && d > 0) { n.x += (dx / d) * (REACH - d) * .012; n.y += (dy / d) * (REACH - d) * .012; }
    }
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < LINK) {
          ctx.strokeStyle = `rgba(150,170,255,${(1 - d / LINK) * .22})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.fillStyle = 'rgba(200,210,255,.7)';
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.2832); ctx.fill();
    }
    if (!reduceMotion) requestAnimationFrame(frame);
  };
  addEventListener('resize', () => { resize(); if (reduceMotion) frame(); });
  addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
  addEventListener('pointerleave', () => { pointer.x = pointer.y = -9999; });
  resize();
  frame();

  /* ---------- page ---------- */
  const input = el('input', {
    type: 'search', placeholder: 'Jump to…', autocomplete: 'off', spellcheck: false, ariaLabel: 'Filter pages',
  });
  const search = el('div', { className: 'search' }, input, el('kbd', { textContent: '/' }));
  search.insertAdjacentHTML('afterbegin',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>');

  const header = el('header', {},
    Object.assign(el('h1'), { innerHTML: 'the<span class="grad">downlowe</span>.com' }),
    search);

  /* ---------- live server status ----------
   * Calls the same /status endpoints as the pages under /servers/.
   * Polls every POLL_MS for WATCH_MS, then pauses. While a server is
   * starting or stopping it keeps going (up to MAX_WATCH_MS) so the tile
   * reaches its final state without the user babysitting it. */
  const API = {
    p4: 'https://ynnitslznt43globekyra7yaea0oijri.lambda-url.us-west-2.on.aws',
    gtnh: 'https://nzasjzruos2pzdfjgidabxvrdm0yucll.lambda-url.us-west-2.on.aws',
  };
  const POLL_MS = 10000, WATCH_MS = 2 * 60000, MAX_WATCH_MS = 10 * 60000, TIMEOUT_MS = 15000;

  const span = (iso, dir) => {
    const mins = Math.floor((dir * (new Date(iso).getTime() - Date.now())) / 60000);
    if (!iso || mins < 1) return 'under a minute';
    const h = Math.floor(mins / 60), m = mins % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  };

  // Turn each controller's response into { tone, label, detail }.
  // tone: online | busy | offline | unknown
  const INTERPRET = {
    p4(s) {
      switch (s.state) {
        case 'stopped': return { tone: 'offline', label: 'Offline', detail: 'Starts on demand' };
        case 'stopping': return { tone: 'busy', label: 'Stopping…', detail: 'Shutting down' };
        case 'pending': return { tone: 'busy', label: 'Starting…', detail: 'Booting the machine' };
        case 'running':
          if (s.p4dUp) {
            return { tone: 'online', label: 'Online',
              detail: s.stopAfterHours && s.stopsAt ? `Stops in ${span(s.stopsAt, 1)}` : 'Stays on until stopped' };
          }
          return { tone: 'busy', label: 'Starting…', detail: 'Machine is up, Perforce is starting' };
        default: return { tone: 'busy', label: String(s.state || 'Unknown'), detail: '' };
      }
    },
    gtnh(s) {
      switch (s.state) {
        case 'stopped': return { tone: 'offline', label: 'Offline', detail: 'Starts on demand' };
        case 'stopping': return { tone: 'busy', label: 'Stopping…', detail: 'Saving the world' };
        case 'pending': return { tone: 'busy', label: 'Starting…', detail: 'Booting the machine' };
        case 'running': {
          const sv = s.server || {};
          if (sv.up) {
            const p = sv.players;
            return { tone: 'online', label: 'Online',
              detail: p ? `${p.online} / ${p.max} player${p.max === 1 ? '' : 's'}` : 'Up' };
          }
          return { tone: 'busy', label: 'Loading…', detail: 'Modpack loading, 3–6 minutes' };
        }
        default: return { tone: 'busy', label: String(s.state || 'Unknown'), detail: '' };
      }
    },
  };

  const paintStatus = ({ pill, detail }, v) => {
    pill.dataset.tone = v.tone;
    pill.lastChild.textContent = v.label;
    detail.textContent = v.detail;
  };

  const watched = [];
  const refreshBtn = el('button', { type: 'button', ariaBusy: 'false' });
  refreshBtn.insertAdjacentHTML('afterbegin',
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></svg>');
  const refreshLabel = el('span', { textContent: 'Refresh' });
  refreshBtn.append(refreshLabel);
  const when = el('span', { className: 'when', ariaLive: 'polite' });
  const tools = el('span', { className: 'tools' }, when, refreshBtn);

  let timer = 0, startedAt = 0, inflight = false, paused = false;

  // Controllers are Lambda functions, so the first call after idle can be slow
  // (cold start). Allow plenty of time and retry once before calling a server
  // unreachable; until then keep showing whatever the tile already says.
  // Admin keys are saved by the /servers/ pages in localStorage (same origin),
  // so anyone already unlocked there gets start/stop here too. The controller
  // is the source of truth: buttons only show when it reports authorized.
  const KEY_STORE = { p4: 'p4-admin-key', gtnh: 'gtnh-admin-key' };
  const adminKey = (kind) => { try { return localStorage.getItem(KEY_STORE[kind]) || ''; } catch { return ''; } };

  const api = async (kind, path, { method = 'GET' } = {}) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const key = adminKey(kind);
      const res = await fetch(`${API[kind]}${path}`, {
        method, cache: 'no-store', signal: ctl.signal, headers: key ? { 'x-admin-key': key } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.message || String(res.status)), { status: res.status });
      return data;
    } finally { clearTimeout(t); }
  };
  const fetchStatus = (kind) => api(kind, '/status');

  // Start/stop live in one contextual button so the tile never shows a
  // control that can't be used right now.
  const paintActions = (w) => {
    const s = w.data, ok = !!(s && s.authorized);
    w.btn.hidden = !ok;
    w.lock.hidden = !s || ok;          // locked: offer the unlock form; unreachable: show nothing
    if (ok) w.form.hidden = true;
    if (!ok) return;
    const state = s.state;
    const stoppable = state === 'running' || state === 'pending';
    const mode = state === 'stopped' ? 'start' : stoppable ? 'stop' : 'wait';
    w.btn.dataset.mode = mode;
    // busy from the click until the controller reports the machine has actually changed state
    const doing = w.expect ? w.expect.mode : w.acting ? mode : '';
    w.btn.disabled = !!doing || mode === 'wait';
    w.btn.ariaBusy = String(!!doing);
    w.btn.textContent = doing ? (doing === 'stop' ? 'Stopping…' : 'Starting…')
      : mode === 'start' ? 'Start' : mode === 'stop' ? 'Stop' : 'Wait…';
    w.btn.ariaLabel = `${mode === 'start' ? 'Start' : mode === 'stop' ? 'Stop' : 'Please wait for'} ${w.name}`;
  };

  const unlock = async (w) => {
    const key = w.input.value.trim();
    if (!key) return;
    try { localStorage.setItem(KEY_STORE[w.kind], key); } catch {}
    w.msg.textContent = 'Checking key…'; w.msg.dataset.kind = '';
    await checkOne(w);
    if (w.data && w.data.authorized) {
      w.input.value = '';
      w.msg.textContent = '';
    } else {
      try { localStorage.removeItem(KEY_STORE[w.kind]); } catch {}
      w.msg.textContent = w.data ? 'That key wasn’t accepted.' : 'Couldn’t reach the controller.';
      w.msg.dataset.kind = 'err';
    }
  };
  const pendingView = (mode) => ({ tone: 'busy', label: mode === 'stop' ? 'Stopping…' : 'Starting…', detail: 'Request sent' });

  const act = async (w) => {
    const mode = w.btn.dataset.mode;
    if (w.acting || (mode !== 'start' && mode !== 'stop')) return;
    if (mode === 'stop') {
      const p = w.data && w.data.server && w.data.server.players;
      const warn = p && p.online > 0 ? `${p.online} player${p.online === 1 ? ' is' : 's are'} online and will be disconnected. ` : '';
      if (!confirm(`${warn}Stop ${w.name}?`)) return;
    }
    w.acting = true; w.msg.textContent = ''; w.msg.dataset.kind = '';
    paintActions(w);
    try {
      await api(w.kind, `/${mode}`, { method: 'POST' });
      // The status panel is the progress indicator. Until the controller catches up, keep
      // showing the new state and keep the button locked so it can't be double-fired.
      w.expect = { mode, until: Date.now() + 90000 };
      paintStatus(w, pendingView(mode));
    } catch (e) {
      if (e.status === 401) { try { localStorage.removeItem(KEY_STORE[w.kind]); } catch {} }
      w.msg.textContent = e.status === 401 ? 'Key rejected. Unlock again to continue.' : (e.message || 'Something went wrong.');
      w.msg.dataset.kind = 'err';
    } finally {
      w.acting = false;
      paintActions(w);
      watch();   // recheck now and keep watching while it starts or stops
    }
  };

  const checkOne = async (w) => {
    const slow = w.pill.dataset.tone === 'checking'
      ? setTimeout(() => { if (w.pill.dataset.tone === 'checking') w.detail.textContent = 'Waking the controller…'; }, 3000)
      : 0;
    try {
      let data;
      try { data = await fetchStatus(w.kind); }
      catch { data = await fetchStatus(w.kind); }   // one immediate retry
      if (w.expect) {
        const st = data.state;
        const landed = w.expect.mode === 'start' ? st !== 'stopped' : !(st === 'running' || st === 'pending');
        if (landed || Date.now() > w.expect.until) w.expect = null;
      }
      const v = w.expect ? pendingView(w.expect.mode) : INTERPRET[w.kind](data);
      w.data = data;
      paintStatus(w, v);
      paintActions(w);
      return v.tone;
    } catch {
      w.data = null;
      paintStatus(w, { tone: 'unknown', label: 'Unreachable', detail: 'Couldn’t reach the controller' });
      paintActions(w);
      return 'unknown';
    } finally { clearTimeout(slow); }
  };
  const setWhen = (paused) => {
    const t = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
    when.textContent = `Updated ${t} · ${paused ? 'auto-refresh paused' : 'rechecking every 10s'}`;
  };

  const check = async () => {
    if (inflight) return;
    inflight = true;
    refreshBtn.disabled = true; refreshBtn.ariaBusy = 'true'; refreshLabel.textContent = 'Checking…';
    const tones = await Promise.all(watched.map(checkOne));
    inflight = false;
    refreshBtn.disabled = false; refreshBtn.ariaBusy = 'false'; refreshLabel.textContent = 'Refresh';

    const transitional = tones.includes('busy');
    const limit = startedAt + (transitional ? MAX_WATCH_MS : WATCH_MS);
    const more = Date.now() + POLL_MS < limit;
    paused = !more;
    setWhen(paused);
    clearTimeout(timer);
    if (more) timer = setTimeout(() => (document.hidden ? ((paused = true), setWhen(true)) : check()), POLL_MS);
  };

  const watch = () => { startedAt = Date.now(); clearTimeout(timer); check(); };
  refreshBtn.addEventListener('click', watch);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !inflight && paused) watch();
  });

  const cards = [];
  let n = 0;
  const sections = SECTIONS.map((s) => {
    const grid = el('div', { className: 'grid' });
    for (const it of s.items) {
      // Cards with controls can't be one big <a> (buttons can't live inside links),
      // so they get a stretched link overlay instead.
      const card = it.status ? el('div', { className: 'card live' }) : el('a', { className: 'card', href: it.path });
      card.style.setProperty('--h', it.hue);
      card.style.setProperty('--d', `${120 + n++ * 70}ms`);
      const extra = [];
      if (it.status) {
        const pill = el('span', { className: 'pill', ariaLive: 'polite' }, el('i', { ariaHidden: 'true' }), el('span'));
        const detail = el('p', { className: 'sdetail' });
        const btn = el('button', { type: 'button' });
        const lock = el('button', { type: 'button', className: 'ghost', textContent: '🔒 Unlock' });
        const actions = el('div', { className: 'actions' }, btn, lock);
        btn.hidden = lock.hidden = true;
        const input = el('input', { type: 'password', placeholder: 'Admin key', autocomplete: 'off', spellcheck: false, ariaLabel: `Admin key for ${it.name}` });
        const form = el('form', { className: 'unlockform' }, input, el('button', { type: 'submit', textContent: 'Unlock' }));
        form.hidden = true;
        const msg = el('p', { className: 'amsg', role: 'status' });
        const w = { kind: it.status, name: it.name, pill, detail, btn, lock, form, input, msg, data: null };
        btn.addEventListener('click', () => act(w));
        lock.addEventListener('click', () => { form.hidden = !form.hidden; if (!form.hidden) input.focus(); });
        form.addEventListener('submit', (e) => { e.preventDefault(); unlock(w); });
        input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { form.hidden = true; lock.focus(); } });
        watched.push(w);
        extra.push(
          el('div', { className: 'statusbar' }, el('div', { className: 'sinfo' }, pill, detail), actions),
          form, msg);
        paintStatus(w, { tone: 'checking', label: 'Checking…', detail: '' });
      }
      if (it.status) card.append(el('a', { className: 'stretch', href: it.path, ariaLabel: `Open ${it.name}` }));
      card.append(
        el('div', { className: 'icon', textContent: it.icon, ariaHidden: 'true' }),
        el('h3', { textContent: it.name }),
        el('p', { textContent: it.desc }),
        ...extra,
        el('div', { className: 'path' }, el('span', { textContent: it.path }), el('span', { className: 'arrow', textContent: '→' })),
      );
      card.dataset.q = `${it.name} ${it.desc} ${it.path}`.toLowerCase();
      cards.push(card);
      grid.append(card);
    }
    const h2 = el('h2', { textContent: s.title });
    if (s.items.some((i) => i.status)) h2.append(tools);
    return el('section', {}, h2, grid);
  });

  const empty = el('p', { className: 'empty', textContent: 'Nothing here. Maybe it hasn’t been built yet.' });
  const footer = el('footer', { textContent: 'Built by AI, Orchestrated by TheDownLowe' });
  document.body.append(el('main', {}, header, ...sections, empty), footer);
  watch();

  /* spotlight + tilt */
  if (finePointer) {
    for (const card of cards) {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
        if (!reduceMotion) {
          const rx = ((y / r.height) - .5) * -8, ry = ((x / r.width) - .5) * 8;
          card.style.transform = `rotateX(${rx}deg) rotateY(${ry}deg) translateY(-3px)`;
        }
      });
      card.addEventListener('pointerleave', () => { card.style.transform = ''; });
    }
  }

  /* filter */
  const applyFilter = () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const hit = !q || c.dataset.q.includes(q);
      c.classList.toggle('hide', !hit);
      if (hit) shown++;
    }
    for (const s of sections) s.hidden = !s.querySelector('.card:not(.hide)');
    empty.classList.toggle('show', shown === 0);
  };
  input.addEventListener('input', applyFilter);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const first = cards.find((c) => !c.classList.contains('hide')); if (first) (first.querySelector('.stretch') || first).click(); }
    if (e.key === 'Escape') { input.value = ''; applyFilter(); input.blur(); }
  });
  addEventListener('keydown', (e) => {
    if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.focus(); }
  });
})();
