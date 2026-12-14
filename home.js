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
        { name: 'GT: New Horizons', path: '/servers/minecraft-gtnh/', icon: '⛏️', hue: 135,
          desc: 'Start, stop and check the Minecraft server.' },
        { name: 'Perforce', path: '/servers/perforce-controller/', icon: '🗄️', hue: 210,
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
  .eyebrow { display:inline-flex; gap:8px; align-items:center; padding:5px 12px; border:1px solid var(--line);
             border-radius:999px; font-size:.78rem; color:var(--muted); background:rgba(255,255,255,.03);
             backdrop-filter:blur(8px); }
  .eyebrow i { width:7px; height:7px; border-radius:50%; background:#3fb950; box-shadow:0 0 10px #3fb950; }
  h1 { margin:18px 0 8px; font-size:clamp(2.4rem,7vw,4.6rem); line-height:1.05; letter-spacing:-.03em; font-weight:800; }
  h1 .grad { background:linear-gradient(100deg,#a78bfa,#38bdf8 45%,#f472b6 90%); background-size:200% 100%;
             -webkit-background-clip:text; background-clip:text; color:transparent; animation:shine 8s linear infinite; }
  @keyframes shine { to { background-position:-200% 0; } }
  .tag { margin:0 auto; max-width:34rem; color:var(--muted); min-height:1.5em; }
  .tag .cursor { display:inline-block; width:2px; height:1em; margin-left:2px; vertical-align:-2px; background:var(--muted);
                 animation:blink 1s steps(1) infinite; }
  @keyframes blink { 50% { opacity:0; } }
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
  section h2::after { content:""; flex:1; height:1px; background:linear-gradient(90deg,var(--line),transparent); }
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
  .card.hide { display:none; }
  .empty { display:none; text-align:center; color:var(--muted); margin-top:48px; }
  .empty.show { display:block; }
  footer { position:relative; z-index:1; text-align:center; padding:0 20px 36px; color:var(--muted); font-size:.8rem; }
  @media (prefers-reduced-motion: reduce) {
    .aurora, h1 .grad, .tag .cursor { animation:none; }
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

  const tag = el('p', { className: 'tag' });
  const header = el('header', {},
    el('span', { className: 'eyebrow' }, el('i'), 'All systems up'),
    Object.assign(el('h1'), { innerHTML: 'the<span class="grad">downlowe</span>.com' }),
    tag, search);

  const cards = [];
  let n = 0;
  const sections = SECTIONS.map((s) => {
    const grid = el('div', { className: 'grid' });
    for (const it of s.items) {
      const card = el('a', { className: 'card', href: it.path });
      card.style.setProperty('--h', it.hue);
      card.style.setProperty('--d', `${120 + n++ * 70}ms`);
      card.append(
        el('div', { className: 'icon', textContent: it.icon, ariaHidden: 'true' }),
        el('h3', { textContent: it.name }),
        el('p', { textContent: it.desc }),
        el('div', { className: 'path' }, el('span', { textContent: it.path }), el('span', { className: 'arrow', textContent: '→' })),
      );
      card.dataset.q = `${it.name} ${it.desc} ${it.path}`.toLowerCase();
      cards.push(card);
      grid.append(card);
    }
    return el('section', {}, el('h2', { textContent: s.title }), grid);
  });

  const empty = el('p', { className: 'empty', textContent: 'Nothing here. Maybe it hasn’t been built yet.' });
  const footer = el('footer', { textContent: `© ${new Date().getFullYear()} The Lowes` });
  document.body.append(el('main', {}, header, ...sections, empty), footer);

  /* typewriter tagline */
  const lines = ['What are you doing here?', 'Pick a place to go.', 'Movies, games and servers, all in one spot.'];
  if (reduceMotion) {
    tag.textContent = lines[1];
  } else {
    const caret = el('span', { className: 'cursor' });
    let li = 0, ci = 0, del = false;
    const tick = () => {
      const t = lines[li];
      ci += del ? -1 : 1;
      tag.textContent = t.slice(0, ci);
      tag.append(caret);
      let wait = del ? 28 : 55;
      if (!del && ci === t.length) { wait = 1800; del = true; }
      else if (del && ci === 0) { del = false; li = (li + 1) % lines.length; wait = 350; }
      setTimeout(tick, wait);
    };
    tick();
  }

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
    if (e.key === 'Enter') { const first = cards.find((c) => !c.classList.contains('hide')); if (first) first.click(); }
    if (e.key === 'Escape') { input.value = ''; applyFilter(); input.blur(); }
  });
  addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.focus(); }
  });
})();
