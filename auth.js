/* Shared sign-in for every page on thedownlowe.com.
 *
 * Uses Amazon Cognito's hosted login with the OAuth authorization-code flow and
 * PKCE (no client secret, no password ever touches our own pages).
 *
 *   dlAuth.login()          send the user to the sign-in page
 *   dlAuth.logout()         revoke the session and sign out everywhere
 *   dlAuth.user()           { username, groups } or null (display only; servers re-check)
 *   dlAuth.can('admin')     true if the signed-in user is in any of the groups
 *   dlAuth.token()          a fresh access token (or null)
 *   dlAuth.peek()           the saved access token without refreshing (or null)
 *   dlAuth.fetch(url, opts) fetch with the Authorization header attached
 *
 * The browser's copy of the user's groups is only used to decide what to show.
 * Every backend verifies the signed token and checks the groups itself.
 */
(() => {
  'use strict';

  const CFG = Object.freeze({
    domain: 'thedownlowe-login.auth.us-west-2.amazoncognito.com',
    clientId: '2hpe61p7qp205mabk7li8v3115',
    redirectPath: '/auth/callback/',
  });
  const TOKENS = 'dl_tokens';
  const PENDING = 'dl_pkce';
  const origin = location.origin;
  const redirectUri = origin + CFG.redirectPath;

  const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
  const decode = (jwt) => {
    try {
      const part = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(part))));
    } catch { return null; }
  };
  const read = () => { try { return JSON.parse(localStorage.getItem(TOKENS)) || null; } catch { return null; } };
  const write = (t) => localStorage.setItem(TOKENS, JSON.stringify(t));
  const clear = () => localStorage.removeItem(TOKENS);

  // Only ever return to a path on this site.
  const safeReturn = (to) => {
    try {
      const u = new URL(to || '/', origin);
      return u.origin === origin ? u.pathname + u.search + u.hash : '/';
    } catch { return '/'; }
  };

  const form = (body) => fetch(`https://${CFG.domain}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });

  const store = (res, previous) => {
    const exp = Date.now() + (res.expires_in || 3600) * 1000;
    write({
      access: res.access_token,
      id: res.id_token || (previous && previous.id),
      refresh: res.refresh_token || (previous && previous.refresh),
      exp,
    });
  };

  async function login(returnTo) {
    const verifier = random(48);
    const state = random(16);
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, returnTo: safeReturn(returnTo || location.href) }));
    const q = new URLSearchParams({
      client_id: CFG.clientId, response_type: 'code', scope: 'openid',
      redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: 'S256',
    });
    location.assign(`https://${CFG.domain}/oauth2/authorize?${q}`);
  }

  // Runs on /auth/callback/. Returns the path to go back to.
  async function handleCallback() {
    const q = new URLSearchParams(location.search);
    const pending = JSON.parse(sessionStorage.getItem(PENDING) || 'null');
    sessionStorage.removeItem(PENDING);
    if (q.get('error')) throw new Error(q.get('error_description') || q.get('error'));
    if (!pending || !q.get('code') || q.get('state') !== pending.state) throw new Error('Sign-in could not be verified. Please try again.');
    const res = await form({
      grant_type: 'authorization_code', client_id: CFG.clientId, code: q.get('code'),
      redirect_uri: redirectUri, code_verifier: pending.verifier,
    });
    if (!res.ok) throw new Error('Sign-in failed. Please try again.');
    store(await res.json());
    return pending.returnTo;
  }

  async function refresh(t) {
    if (!t.refresh) return null;
    try {
      const res = await form({ grant_type: 'refresh_token', client_id: CFG.clientId, refresh_token: t.refresh });
      if (!res.ok) return null;
      store(await res.json(), t);
      return read();
    } catch { return null; }
  }

  let inflight = null;
  async function token() {
    let t = read();
    if (!t) return null;
    if (t.exp - Date.now() > 120000) return t.access;
    inflight = inflight || refresh(t).finally(() => { inflight = null; });
    t = await inflight;
    if (!t) { clear(); return null; }
    return t.access;
  }

  // Synchronous: the saved access token if it hasn't expired (it is kept fresh by token()).
  function peek() {
    const t = read();
    return t && t.exp > Date.now() ? t.access : null;
  }

  function user() {
    const t = read();
    const p = t && decode(t.id || t.access);
    if (!p) return null;
    const groups = p['cognito:groups'] || [];
    return { username: p['cognito:username'] || p.username || '', groups: Array.isArray(groups) ? groups : [] };
  }

  const can = (...need) => {
    const u = user();
    return !!u && (u.groups.includes('admin') || need.some((g) => u.groups.includes(g)));
  };

  async function logout() {
    const t = read();
    clear();
    if (t && t.refresh) {
      try {
        await fetch(`https://${CFG.domain}/oauth2/revoke`, {
          method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: t.refresh, client_id: CFG.clientId }),
        });
      } catch { /* the hosted logout below still ends the session */ }
    }
    location.assign(`https://${CFG.domain}/logout?${new URLSearchParams({ client_id: CFG.clientId, logout_uri: origin + '/' })}`);
  }

  async function authFetch(url, opts = {}) {
    const t = await token();
    const headers = new Headers(opts.headers || {});
    if (t) headers.set('Authorization', `Bearer ${t}`);
    return fetch(url, { ...opts, headers });
  }

  window.dlAuth = Object.freeze({ login, logout, user, can, token, peek, fetch: authFetch, handleCallback });
})();
