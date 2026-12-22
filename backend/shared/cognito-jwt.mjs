// Verifies Cognito access tokens (RS256) without any third-party dependency.
// Checks: signature against the pool's published keys, issuer, token type,
// app client and expiry. Returns the claims, or null for anything invalid.
import { createPublicKey, createVerify } from "node:crypto";

const REGION    = process.env.COGNITO_REGION    || "us-west-2";
const POOL_ID   = process.env.COGNITO_POOL_ID   || "";
// One or more app client IDs, comma separated.
const CLIENT_IDS = (process.env.COGNITO_CLIENT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);
const ISSUER    = `https://cognito-idp.${REGION}.amazonaws.com/${POOL_ID}`;

let keyCache = { keys: new Map(), fetchedAt: 0 };

async function loadKeys() {
  const res = await fetch(`${ISSUER}/.well-known/jwks.json`);
  if (!res.ok) throw new Error("jwks fetch failed");
  const { keys } = await res.json();
  keyCache = {
    keys: new Map(keys.map((k) => [k.kid, createPublicKey({ key: k, format: "jwk" })])),
    fetchedAt: Date.now(),
  };
}

async function keyFor(kid) {
  const age = Date.now() - keyCache.fetchedAt;
  if (keyCache.keys.has(kid) && age < 60 * 60 * 1000) return keyCache.keys.get(kid);
  // refetch at most once a minute so a bogus kid can't be used to hammer the endpoint
  if (age > 60 * 1000) await loadKeys();
  return keyCache.keys.get(kid) || null;
}
const parse = (s) => JSON.parse(Buffer.from(s, "base64url").toString("utf8"));

export async function verifyAccessToken(token) {
  try {
    if (!POOL_ID || !CLIENT_IDS.length || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = parse(parts[0]);
    if (header.alg !== "RS256" || !header.kid) return null;
    const key = await keyFor(header.kid);
    if (!key) return null;
    const ok = createVerify("RSA-SHA256").update(`${parts[0]}.${parts[1]}`).verify(key, Buffer.from(parts[2], "base64url"));
    if (!ok) return null;
    const c = parse(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if (c.iss !== ISSUER || c.token_use !== "access" || !CLIENT_IDS.includes(c.client_id)) return null;
    if (typeof c.exp !== "number" || c.exp <= now) return null;
    if (typeof c.nbf === "number" && c.nbf > now + 30) return null;
    return c;
  } catch {
    return null;
  }
}

export const groupsOf = (claims) => {
  const g = claims && claims["cognito:groups"];
  return Array.isArray(g) ? g : [];
};

// The admin group can do everything; otherwise one of the named groups is required.
export const hasGroup = (claims, ...wanted) => {
  const g = groupsOf(claims);
  return g.includes("admin") || wanted.some((w) => g.includes(w));
};

export const bearer = (event) => {
  const h = event.headers || {};
  const v = h.authorization || h.Authorization || "";
  return v.startsWith("Bearer ") ? v.slice(7).trim() : "";
};
