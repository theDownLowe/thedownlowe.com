// User management for thedownlowe.com. Sits behind API Gateway's Cognito JWT
// authorizer (the token is already verified when we get here) and additionally
// requires the caller to be in the "admin" group.
import {
  CognitoIdentityProviderClient, ListUsersCommand, ListGroupsCommand, AdminListGroupsForUserCommand,
  AdminCreateUserCommand, AdminDeleteUserCommand, AdminAddUserToGroupCommand, AdminRemoveUserFromGroupCommand,
  AdminSetUserPasswordCommand, AdminEnableUserCommand, AdminDisableUserCommand, AdminUserGlobalSignOutCommand,
  AdminGetUserCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { randomInt } from "node:crypto";

const idp  = new CognitoIdentityProviderClient({});
const POOL = process.env.COGNITO_POOL_ID;
const ORIGIN = process.env.ALLOWED_ORIGIN || "https://thedownlowe.com";
const NEW_USERNAME = /^[a-z0-9_]{2,20}$/;       // rule for accounts created here
const ANY_USERNAME = /^[a-z0-9_.@-]{1,128}$/i;    // accounts created elsewhere (e.g. the console) can still be managed

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": ORIGIN, vary: "Origin" },
  body: JSON.stringify(body),
});

const claimsOf = (event) => event.requestContext?.authorizer?.jwt?.claims ?? {};
const groupsOf = (claims) => {
  const raw = claims["cognito:groups"];
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? "").split(/[\s,\[\]]+/).filter(Boolean);   // API Gateway renders lists like "[admin movies]"
};

// 20 chars with every character class, so it always satisfies the pool's password policy.
function tempPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#%^*-_=+"];
  const pick = (s) => s[randomInt(s.length)];
  const chars = sets.flatMap((s) => [pick(s), pick(s), pick(s)]);
  const all = sets.join("");
  while (chars.length < 20) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = randomInt(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join("");
}

// Group descriptions are written as "Category | Label | Help text". Anything that doesn't follow that
// format still works: it lands under "Other" and uses its group name as the label.
function describeGroup(g) {
  const parts = String(g.Description ?? "").split("|").map((s) => s.trim());
  const structured = parts.length >= 3 && parts[0] && parts[1];
  return {
    name: g.GroupName,
    category: structured ? parts[0] : "Other",
    label: structured ? parts[1] : g.GroupName,
    help: structured ? parts.slice(2).join(" | ") : (g.Description ?? ""),
  };
}

async function knownGroups() {
  const res = await idp.send(new ListGroupsCommand({ UserPoolId: POOL, Limit: 60 }));
  return (res.Groups ?? []).map(describeGroup);
}
async function userGroups(username) {
  const res = await idp.send(new AdminListGroupsForUserCommand({ UserPoolId: POOL, Username: username }));
  return (res.Groups ?? []).map((g) => g.GroupName).sort();
}

const shape = (u, groups) => ({
  username: u.Username,
  status: u.UserStatus,
  enabled: u.Enabled,
  created: u.UserCreateDate,
  groups,
});

async function listUsers() {
  const users = [];
  let token;
  do {
    const res = await idp.send(new ListUsersCommand({ UserPoolId: POOL, Limit: 60, PaginationToken: token }));
    users.push(...(res.Users ?? []));
    token = res.PaginationToken;
  } while (token);
  const out = await Promise.all(users.map(async (u) => shape(u, await userGroups(u.Username))));
  return out.sort((a, b) => a.username.localeCompare(b.username));
}

function checkGroups(wanted, valid) {
  const names = new Set(valid.map((g) => g.name));
  if (!Array.isArray(wanted) || wanted.some((g) => typeof g !== "string" || !names.has(g))) throw bad("Unknown group");
}

async function setGroups(username, wanted, valid) {
  checkGroups(wanted, valid);
  const have = new Set(await userGroups(username));
  const want = new Set(wanted);
  for (const g of want) if (!have.has(g)) await idp.send(new AdminAddUserToGroupCommand({ UserPoolId: POOL, Username: username, GroupName: g }));
  for (const g of have) if (!want.has(g)) await idp.send(new AdminRemoveUserFromGroupCommand({ UserPoolId: POOL, Username: username, GroupName: g }));
  return [...want].sort();
}

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

export const handler = async (event) => {
  const method = event.requestContext?.http?.method;
  if (method === "OPTIONS") return json(204, {});
  const claims = claimsOf(event);
  const me = String(claims.username ?? "").toLowerCase();
  if (!groupsOf(claims).includes("admin")) return json(403, { error: "Admins only" });
  // Admins can create users and grant access, so they must have two-step sign-in turned on.
  // (Everyone else may choose; see /account/.)
  try {
    const caller = await idp.send(new AdminGetUserCommand({ UserPoolId: POOL, Username: me }));
    if (!(caller.UserMFASettingList ?? []).includes("SOFTWARE_TOKEN_MFA")) {
      return json(403, { code: "mfa-required", error: "Turn on your authenticator app in your account settings before managing users." });
    }
  } catch (e) {
    console.error("mfa check failed:", e.name);
    return json(403, { error: "Could not verify your account" });
  }

  const parts = (event.rawPath ?? "").replace(/^\/admin\/api\/?/, "").split("/").filter(Boolean);
  const [r0, r1, r2] = parts;
  let body = {};
  if (event.body) { try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body); } catch { return json(400, { error: "Invalid JSON" }); } }

  try {
    if (method === "GET" && r0 === "users" && !r1) return json(200, { users: await listUsers(), groups: await knownGroups() });

    if (method === "POST" && r0 === "users" && !r1) {
      const username = String(body.username ?? "").trim().toLowerCase();
      if (!NEW_USERNAME.test(username)) throw bad("Username must be 2-20 characters: letters, numbers, underscore");
      const groups = await knownGroups();
      checkGroups(body.groups ?? [], groups);          // validate before creating anything
      const password = tempPassword();
      await idp.send(new AdminCreateUserCommand({ UserPoolId: POOL, Username: username, TemporaryPassword: password, MessageAction: "SUPPRESS" }));
      await setGroups(username, body.groups ?? [], groups);
      return json(201, { username, temporaryPassword: password });
    }

    if (r0 === "users" && r1) {
      const username = decodeURIComponent(r1).toLowerCase();
      if (!ANY_USERNAME.test(username)) throw bad("Invalid username");
      const self = username === me;

      if (method === "PUT" && r2 === "groups") {
        const groups = await knownGroups();
        if (self && !(body.groups ?? []).includes("admin")) throw bad("You can't remove your own admin access");
        return json(200, { groups: await setGroups(username, body.groups ?? [], groups) });
      }
      if (method === "POST" && r2 === "reset") {
        // New temporary password, and every existing session is signed out.
        const password = tempPassword();
        await idp.send(new AdminSetUserPasswordCommand({ UserPoolId: POOL, Username: username, Password: password, Permanent: false }));
        await idp.send(new AdminUserGlobalSignOutCommand({ UserPoolId: POOL, Username: username }));
        return json(200, { username, temporaryPassword: password });
      }
      if (method === "POST" && (r2 === "disable" || r2 === "enable")) {
        if (self) throw bad("You can't disable your own account");
        if (r2 === "disable") {
          await idp.send(new AdminDisableUserCommand({ UserPoolId: POOL, Username: username }));
          await idp.send(new AdminUserGlobalSignOutCommand({ UserPoolId: POOL, Username: username }));
        } else {
          await idp.send(new AdminEnableUserCommand({ UserPoolId: POOL, Username: username }));
        }
        return json(200, { username, enabled: r2 === "enable" });
      }
      if (method === "POST" && r2 === "recreate") {
        // Lost authenticator or locked out: same username and groups, brand new password and MFA enrolment.
        if (self) throw bad("Use another admin account to reset your own login");
        const groups = await userGroups(username);
        const password = tempPassword();
        await idp.send(new AdminGetUserCommand({ UserPoolId: POOL, Username: username }));
        await idp.send(new AdminDeleteUserCommand({ UserPoolId: POOL, Username: username }));
        await idp.send(new AdminCreateUserCommand({ UserPoolId: POOL, Username: username, TemporaryPassword: password, MessageAction: "SUPPRESS" }));
        await setGroups(username, groups, await knownGroups());
        return json(200, { username, temporaryPassword: password });
      }
      if (method === "DELETE" && !r2) {
        if (self) throw bad("You can't delete your own account");
        await idp.send(new AdminDeleteUserCommand({ UserPoolId: POOL, Username: username }));
        return json(200, { deleted: username });
      }
    }
    return json(404, { error: "Not found" });
  } catch (e) {
    if (e.status) return json(e.status, { error: e.message });
    const name = e.name ?? "Error";
    console.error("admin api error:", name);   // never log request bodies: they can contain passwords
    if (name === "UsernameExistsException") return json(409, { error: "That username already exists" });
    if (name === "UserNotFoundException") return json(404, { error: "User not found" });
    return json(500, { error: "Something went wrong" });
  }
};
