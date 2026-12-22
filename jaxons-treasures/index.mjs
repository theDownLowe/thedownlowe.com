/**
 * Jaxon's Treasures — Inventory & Sales Tracker
 * Lambda handler — all routes implemented
 *
 * DynamoDB tables:
 *   jt-items        PK: itemId (String)
 *   jt-transactions PK: transactionId (String)
 *   jt-carts        PK: cartId (String)
 *
 * Environment variables:
 *   AUTH_SECRET     — secret for signing JWTs (any long random string)
 *   OWNER_PASSWORD  — login password for the shop owner
 *   IMAGES_BUCKET   — S3 bucket name for product images
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
  DeleteCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import { createHmac, randomUUID } from "crypto";
import { verifyAccessToken, hasGroup, bearer } from "./cognito-jwt.mjs";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

// S3 client is instantiated lazily so a missing @aws-sdk/client-s3 or
// @aws-sdk/s3-request-presigner doesn't prevent the rest of the Lambda loading.
let _s3, _getSignedUrl;
async function getS3() {
  if (!_s3) {
    const { S3Client }      = await import("@aws-sdk/client-s3");
    const { getSignedUrl }  = await import("@aws-sdk/s3-request-presigner");
    _s3           = new S3Client({});
    _getSignedUrl = getSignedUrl;
  }
  return { s3: _s3, getSignedUrl: _getSignedUrl };
}

const ITEMS_TABLE  = "jt-items";
const TX_TABLE     = "jt-transactions";
const CARTS_TABLE  = "jt-carts";
const DEALS_TABLE  = "jt-deals";

const AUTH_SECRET      = process.env.AUTH_SECRET      ?? "change-me";
const OWNER_PASSWORD   = process.env.OWNER_PASSWORD   ?? "";
// The shared owner password keeps working only while LEGACY_AUTH is not "off".
const LEGACY_AUTH      = process.env.LEGACY_AUTH !== "off";
const IMAGES_BUCKET    = process.env.IMAGES_BUCKET    ?? "";

// ── Helpers ───────────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin":  process.env.ALLOWED_ORIGIN ?? "https://thedownlowe.com",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
};

const ok      = (b) => ({ statusCode: 200, headers: CORS, body: JSON.stringify(b) });
const created = (b) => ({ statusCode: 201, headers: CORS, body: JSON.stringify(b) });
const err     = (s, m) => ({ statusCode: s,   headers: CORS, body: JSON.stringify({ error: m }) });

function parseBody(event) {
  try { return JSON.parse(event.body ?? "{}"); } catch { return {}; }
}

// ── JWT ───────────────────────────────────────────────────────────────────────

function signJwt(payload) {
  const enc    = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const header = enc({ alg: "HS256", typ: "JWT" });
  const body   = enc(payload);
  const sig    = createHmac("sha256", AUTH_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verifyJwt(token) {
  try {
    const [header, body, sig] = token.split(".");
    const expected = createHmac("sha256", AUTH_SECRET).update(`${header}.${body}`).digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

// Resolves who is calling. Cognito sign-in is the normal path: the shop owner
// is anyone in the "jaxon-owner" (or "admin") group.
async function authenticate(event) {
  const token = bearer(event);
  if (!token) return null;
  const claims = await verifyAccessToken(token);
  if (claims) return { via: "cognito", owner: hasGroup(claims, "jaxon-owner"), username: claims.username };
  if (LEGACY_AUTH) {
    const payload = verifyJwt(token);
    if (payload && payload.role === "owner") return { via: "legacy", owner: true };
  }
  return null;
}

function requireOwner(event) {
  const a = event.auth;
  if (!a) throw Object.assign(new Error("Unauthorized"), { status: 401 });
  if (!a.owner) throw Object.assign(new Error("Forbidden"), { status: 403 });
  return a;
}

// ── Main handler ──────────────────────────────────────────────────────────────

export const handler = async (event) => {
  const method  = event.requestContext?.http?.method ?? event.httpMethod;
  const rawPath = event.rawPath ?? event.path ?? "";

  if (method === "OPTIONS") return ok({});
  event.auth = await authenticate(event);

  const trimmed  = rawPath.replace(/^\/jaxons-treasures\/?/, "");
  const segments = trimmed.split("/").filter(Boolean);
  const [s0, s1, s2] = segments;

  try {
    // ── Auth ──────────────────────────────────────────────────────────────────
    if (method === "POST" && s0 === "auth" && s1 === "login") {
      if (!LEGACY_AUTH) return err(410, "Sign in with your thedownlowe.com account instead");
      return await login(event);
    }

    // ── Items (GET routes are public for QR scan flow) ────────────────────────
    if (method === "GET"    && s0 === "items" && !s1)
      return await getItems();
    if (method === "GET"    && s0 === "items" && s1 && !s2)
      return await getItem(s1);
    if (method === "POST"   && s0 === "items" && !s1)
      { requireOwner(event); return await createItem(event); }
    if (method === "PUT"    && s0 === "items" && s1 && !s2)
      { requireOwner(event); return await updateItem(event, s1); }
    if (method === "DELETE" && s0 === "items" && s1 && !s2)
      { requireOwner(event); return await deleteItem(s1); }
    if (method === "POST"   && s0 === "items" && s1 && s2 === "sell")
      { requireOwner(event); return await sellItem(event, s1); }
    if (method === "POST"   && s0 === "items" && s1 && s2 === "image-url")
      { requireOwner(event); return await getImageUploadUrl(s1); }

    // ── Carts ─────────────────────────────────────────────────────────────────
    if (method === "GET"    && s0 === "carts" && !s1)
      { requireOwner(event); return await getCarts(); }
    if (method === "POST"   && s0 === "carts" && !s1)
      { requireOwner(event); return await createCart(event); }
    if (method === "GET"    && s0 === "carts" && s1 && !s2)
      { requireOwner(event); return await getCart(s1); }
    if (method === "PUT"    && s0 === "carts" && s1 && !s2)
      { requireOwner(event); return await updateCart(event, s1); }
    if (method === "DELETE" && s0 === "carts" && s1 && !s2)
      { requireOwner(event); return await deleteCart(s1); }
    if (method === "POST"   && s0 === "carts" && s1 && s2 === "checkout")
      { requireOwner(event); return await checkoutCart(s1); }

    // ── Transactions ──────────────────────────────────────────────────────────
    if (method === "GET"    && s0 === "transactions" && !s1)
      { requireOwner(event); return await getTransactions(event); }
    if (method === "PUT"    && s0 === "transactions" && s1 && !s2)
      { requireOwner(event); return await updateTransaction(event, s1); }
    if (method === "DELETE" && s0 === "transactions" && s1 && !s2)
      { requireOwner(event); return await deleteTransaction(s1); }

    // ── Revenue ───────────────────────────────────────────────────────────────
    if (method === "GET" && s0 === "revenue" && !s1)
      { requireOwner(event); return await getRevenue(); }
    if (method === "GET" && s0 === "revenue" && s1 === "today")
      { requireOwner(event); return await getRevenueToday(); }

    // ── Deals ─────────────────────────────────────────────────────────────────
    if (method === "GET"    && s0 === "deals" && !s1)
      { requireOwner(event); return await getDeals(); }
    if (method === "POST"   && s0 === "deals" && !s1)
      { requireOwner(event); return await createDeal(event); }
    if (method === "PUT"    && s0 === "deals" && s1 && !s2)
      { requireOwner(event); return await updateDeal(event, s1); }
    if (method === "DELETE" && s0 === "deals" && s1 && !s2)
      { requireOwner(event); return await deleteDeal(s1); }

    return err(404, "Not found");
  } catch (e) {
    if (e.status === 401 || e.status === 403) return err(e.status, e.message);
    console.error(`[${method}] ${rawPath}`, e?.name, e?.message, e?.code);
    return err(500, "Internal server error");
  }
};

// ── Auth ──────────────────────────────────────────────────────────────────────

async function login(event) {
  const { password } = parseBody(event);
  if (!OWNER_PASSWORD || password !== OWNER_PASSWORD)
    return err(401, "Invalid password");
  const now = Math.floor(Date.now() / 1000);
  const token = signJwt({ role: "owner", iat: now, exp: now + 60 * 60 * 24 * 30 });
  return ok({ token });
}

// ── Items ─────────────────────────────────────────────────────────────────────

async function getItems() {
  const { Items = [] } = await ddb.send(new ScanCommand({ TableName: ITEMS_TABLE }));
  Items.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  return ok({ items: Items });
}

async function getItem(itemId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: ITEMS_TABLE, Key: { itemId } }));
  if (!Item) return err(404, "Item not found");
  return ok({ item: Item });
}

async function createItem(event) {
  const { name, price, quantity = 0, category = "", description = "" } = parseBody(event);
  if (!name) return err(400, "name is required");
  const now  = new Date().toISOString();
  const item = {
    itemId:      randomUUID(),
    name,
    price:       Number(price ?? 0),
    quantity:    Number(quantity),
    category:    category.toLowerCase(),
    description,
    imageUrl:    "",
    createdAt:   now,
    updatedAt:   now,
  };
  await ddb.send(new PutCommand({ TableName: ITEMS_TABLE, Item: item }));
  return created({ item });
}

async function updateItem(event, itemId) {
  const updates = parseBody(event);
  const { Item } = await ddb.send(new GetCommand({ TableName: ITEMS_TABLE, Key: { itemId } }));
  if (!Item) return err(404, "Item not found");

  const allowed = ["name", "price", "quantity", "category", "description", "imageUrl"];
  const expParts = [], expNames = {}, expValues = {};

  for (const key of allowed) {
    if (updates[key] !== undefined) {
      expParts.push(`#${key} = :${key}`);
      expNames[`#${key}`]  = key;
      expValues[`:${key}`] = (key === "price" || key === "quantity")
        ? Number(updates[key])
        : key === "category"
        ? String(updates[key] ?? "").toLowerCase()
        : updates[key];
    }
  }
  if (!expParts.length) return ok({ item: Item });

  expParts.push("#updatedAt = :updatedAt");
  expNames["#updatedAt"]    = "updatedAt";
  expValues[":updatedAt"]   = new Date().toISOString();

  const { Attributes } = await ddb.send(new UpdateCommand({
    TableName:                 ITEMS_TABLE,
    Key:                       { itemId },
    UpdateExpression:          `SET ${expParts.join(", ")}`,
    ExpressionAttributeNames:  expNames,
    ExpressionAttributeValues: expValues,
    ReturnValues:              "ALL_NEW",
  }));
  return ok({ item: Attributes });
}

async function deleteItem(itemId) {
  await ddb.send(new DeleteCommand({ TableName: ITEMS_TABLE, Key: { itemId } }));
  return ok({ deleted: true });
}

// ── Sell ──────────────────────────────────────────────────────────────────────

async function sellItem(event, itemId) {
  const { quantity = 1, priceOverride, note = "", cartId } = parseBody(event);
  const qty = Number(quantity);
  if (qty < 1) return err(400, "quantity must be at least 1");

  const { Item } = await ddb.send(new GetCommand({ TableName: ITEMS_TABLE, Key: { itemId } }));
  if (!Item) return err(404, "Item not found");
  if (Item.quantity < qty) return err(400, `Only ${Item.quantity} in stock`);

  const salePrice = priceOverride !== undefined ? Number(priceOverride) : Item.price;
  const now = new Date().toISOString();

  await ddb.send(new UpdateCommand({
    TableName:                 ITEMS_TABLE,
    Key:                       { itemId },
    UpdateExpression:          "SET #q = #q - :qty, #u = :now",
    ExpressionAttributeNames:  { "#q": "quantity", "#u": "updatedAt" },
    ExpressionAttributeValues: { ":qty": qty, ":now": now },
  }));

  const tx = {
    transactionId: randomUUID(),
    itemId,
    itemName:  Item.name,
    quantity:  qty,
    salePrice,
    total:     salePrice * qty,
    soldAt:    now,
    note,
    cartId:    cartId ?? null,
  };
  await ddb.send(new PutCommand({ TableName: TX_TABLE, Item: tx }));
  return ok({ transaction: tx, remainingStock: Item.quantity - qty });
}

// ── Image upload ──────────────────────────────────────────────────────────────

async function getImageUploadUrl(itemId) {
  if (!IMAGES_BUCKET) return err(500, "IMAGES_BUCKET not configured");
  const { s3, getSignedUrl }  = await getS3();
  const { PutObjectCommand }  = await import("@aws-sdk/client-s3");
  const key       = `images/${itemId}`;
  const command   = new PutObjectCommand({
    Bucket:      IMAGES_BUCKET,
    Key:         key,
    ContentType: "image/jpeg",
  });
  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 });
  const imageUrl  = `https://${IMAGES_BUCKET}.s3.amazonaws.com/${key}`;
  return ok({ uploadUrl, imageUrl });
}

// ── Carts ─────────────────────────────────────────────────────────────────────

async function getCarts() {
  const { Items = [] } = await ddb.send(new ScanCommand({
    TableName:                 CARTS_TABLE,
    FilterExpression:          "#s = :open",
    ExpressionAttributeNames:  { "#s": "status" },
    ExpressionAttributeValues: { ":open": "open" },
  }));
  Items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  return ok({ carts: Items });
}

async function createCart(event) {
  const { customerName = "", customerEmail = "" } = parseBody(event);
  const now  = new Date().toISOString();
  const cart = {
    cartId:        randomUUID(),
    customerName,
    customerEmail,
    lines:         [],
    status:        "open",
    total:         0,
    createdAt:     now,
    updatedAt:     now,
    completedAt:   null,
  };
  await ddb.send(new PutCommand({ TableName: CARTS_TABLE, Item: cart }));
  return created({ cart });
}

async function getCart(cartId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: CARTS_TABLE, Key: { cartId } }));
  if (!Item) return err(404, "Cart not found");
  return ok({ cart: Item });
}

async function updateCart(event, cartId) {
  const { lines, customerName, customerEmail } = parseBody(event);
  const { Item } = await ddb.send(new GetCommand({ TableName: CARTS_TABLE, Key: { cartId } }));
  if (!Item)                    return err(404, "Cart not found");
  if (Item.status !== "open")   return err(400, "Cart is not open");

  const newLines = lines ?? Item.lines;
  const total    = newLines.reduce((sum, l) => sum + Number(l.price) * Number(l.quantity), 0);
  const now      = new Date().toISOString();

  const { Attributes } = await ddb.send(new UpdateCommand({
    TableName:                 CARTS_TABLE,
    Key:                       { cartId },
    UpdateExpression:          "SET #lines = :lines, #total = :total, #cn = :cn, #ce = :ce, #u = :u",
    ExpressionAttributeNames:  { "#lines": "lines", "#total": "total", "#cn": "customerName", "#ce": "customerEmail", "#u": "updatedAt" },
    ExpressionAttributeValues: {
      ":lines": newLines,
      ":total": total,
      ":cn":    customerName   ?? Item.customerName,
      ":ce":    customerEmail  ?? Item.customerEmail,
      ":u":     now,
    },
    ReturnValues: "ALL_NEW",
  }));
  return ok({ cart: Attributes });
}

async function deleteCart(cartId) {
  const { Item } = await ddb.send(new GetCommand({ TableName: CARTS_TABLE, Key: { cartId } }));
  if (!Item) return err(404, "Cart not found");
  await ddb.send(new UpdateCommand({
    TableName:                 CARTS_TABLE,
    Key:                       { cartId },
    UpdateExpression:          "SET #s = :s",
    ExpressionAttributeNames:  { "#s": "status" },
    ExpressionAttributeValues: { ":s": "cancelled" },
  }));
  return ok({ cancelled: true });
}

async function checkoutCart(cartId) {
  const { Item: cart } = await ddb.send(new GetCommand({ TableName: CARTS_TABLE, Key: { cartId } }));
  if (!cart)                   return err(404, "Cart not found");
  if (cart.status !== "open")  return err(400, "Cart is not open");
  if (!cart.lines?.length)     return err(400, "Cart is empty");

  const now          = new Date().toISOString();
  const transactions = [];

  for (const line of cart.lines) {
    const { Item: item } = await ddb.send(new GetCommand({ TableName: ITEMS_TABLE, Key: { itemId: line.itemId } }));
    if (!item)                          return err(400, `Item "${line.name}" not found`);
    if (item.quantity < line.quantity)  return err(400, `Only ${item.quantity} of "${item.name}" in stock`);

    await ddb.send(new UpdateCommand({
      TableName:                 ITEMS_TABLE,
      Key:                       { itemId: line.itemId },
      UpdateExpression:          "SET #q = #q - :qty, #u = :now",
      ExpressionAttributeNames:  { "#q": "quantity", "#u": "updatedAt" },
      ExpressionAttributeValues: { ":qty": Number(line.quantity), ":now": now },
    }));

    const tx = {
      transactionId: randomUUID(),
      itemId:        line.itemId,
      itemName:      line.name,
      quantity:      Number(line.quantity),
      salePrice:     Number(line.price),
      total:         Number(line.price) * Number(line.quantity),
      soldAt:        now,
      cartId,
      note:          "",
    };
    await ddb.send(new PutCommand({ TableName: TX_TABLE, Item: tx }));
    transactions.push(tx);
  }

  await ddb.send(new UpdateCommand({
    TableName:                 CARTS_TABLE,
    Key:                       { cartId },
    UpdateExpression:          "SET #s = :s, #ca = :ca",
    ExpressionAttributeNames:  { "#s": "status", "#ca": "completedAt" },
    ExpressionAttributeValues: { ":s": "completed", ":ca": now },
  }));

  return ok({ transactions, total: cart.total });
}

// ── Transactions ──────────────────────────────────────────────────────────────

async function getTransactions(event) {
  const qs      = event.queryStringParameters ?? {};
  const { date, itemId: filterItem } = qs;

  let filterExpr = "";
  const exprNames  = {};
  const exprValues = {};

  if (date) {
    filterExpr += "#soldAt >= :ds AND #soldAt <= :de";
    exprNames["#soldAt"]  = "soldAt";
    exprValues[":ds"]     = `${date}T00:00:00.000Z`;
    exprValues[":de"]     = `${date}T23:59:59.999Z`;
  }
  if (filterItem) {
    if (filterExpr) filterExpr += " AND ";
    filterExpr += "#iid = :iid";
    exprNames["#iid"]  = "itemId";
    exprValues[":iid"] = filterItem;
  }

  const params = { TableName: TX_TABLE };
  if (filterExpr) {
    params.FilterExpression          = filterExpr;
    params.ExpressionAttributeNames  = exprNames;
    params.ExpressionAttributeValues = exprValues;
  }

  const { Items = [] } = await ddb.send(new ScanCommand(params));
  Items.sort((a, b) => (b.soldAt ?? "").localeCompare(a.soldAt ?? ""));
  return ok({ transactions: Items });
}

async function updateTransaction(event, transactionId) {
  const { quantity, salePrice, note } = parseBody(event);
  const { Item } = await ddb.send(new GetCommand({ TableName: TX_TABLE, Key: { transactionId } }));
  if (!Item) return err(404, "Transaction not found");

  const newQty   = quantity  !== undefined ? Number(quantity)  : Item.quantity;
  const newPrice = salePrice !== undefined ? Number(salePrice) : Item.salePrice;

  const { Attributes } = await ddb.send(new UpdateCommand({
    TableName:                 TX_TABLE,
    Key:                       { transactionId },
    UpdateExpression:          "SET #q = :q, #sp = :sp, #t = :t, #n = :n",
    ExpressionAttributeNames:  { "#q": "quantity", "#sp": "salePrice", "#t": "total", "#n": "note" },
    ExpressionAttributeValues: {
      ":q":  newQty,
      ":sp": newPrice,
      ":t":  newQty * newPrice,
      ":n":  note ?? Item.note,
    },
    ReturnValues: "ALL_NEW",
  }));
  return ok({ transaction: Attributes });
}

async function deleteTransaction(transactionId) {
  const { Item: tx } = await ddb.send(new GetCommand({ TableName: TX_TABLE, Key: { transactionId } }));
  if (tx?.itemId && tx?.quantity) {
    // Restore the sold quantity back to the item
    await ddb.send(new UpdateCommand({
      TableName:                 ITEMS_TABLE,
      Key:                       { itemId: tx.itemId },
      UpdateExpression:          "SET #q = #q + :qty, #u = :now",
      ExpressionAttributeNames:  { "#q": "quantity", "#u": "updatedAt" },
      ExpressionAttributeValues: { ":qty": Number(tx.quantity), ":now": new Date().toISOString() },
    }));
  }
  await ddb.send(new DeleteCommand({ TableName: TX_TABLE, Key: { transactionId } }));
  return ok({ deleted: true, restoredQty: tx?.quantity ?? 0 });
}

// ── Revenue ───────────────────────────────────────────────────────────────────

function aggregateRevenue(items) {
  const byItem = {};
  let totalRevenue = 0, unitsSold = 0;

  for (const tx of items) {
    totalRevenue += tx.total    ?? 0;
    unitsSold    += tx.quantity ?? 0;
    if (!byItem[tx.itemId]) byItem[tx.itemId] = { itemId: tx.itemId, name: tx.itemName, revenue: 0, units: 0 };
    byItem[tx.itemId].revenue += tx.total    ?? 0;
    byItem[tx.itemId].units   += tx.quantity ?? 0;
  }

  return {
    totalRevenue,
    unitsSold,
    breakdown: Object.values(byItem).sort((a, b) => b.revenue - a.revenue),
  };
}

async function getRevenue() {
  const { Items = [] } = await ddb.send(new ScanCommand({ TableName: TX_TABLE }));
  return ok(aggregateRevenue(Items));
}

async function getRevenueToday() {
  const today = new Date().toISOString().split("T")[0];
  const { Items = [] } = await ddb.send(new ScanCommand({
    TableName:                 TX_TABLE,
    FilterExpression:          "#s >= :start AND #s <= :end",
    ExpressionAttributeNames:  { "#s": "soldAt" },
    ExpressionAttributeValues: {
      ":start": `${today}T00:00:00.000Z`,
      ":end":   `${today}T23:59:59.999Z`,
    },
  }));
  return ok({ ...aggregateRevenue(Items), transactions: Items });
}

// ── Deals ─────────────────────────────────────────────────────────────────────

async function getDeals() {
  const { Items = [] } = await ddb.send(new ScanCommand({ TableName: DEALS_TABLE }));
  Items.sort((a, b) => (a.category ?? "").localeCompare(b.category ?? ""));
  return ok({ deals: Items });
}

async function createDeal(event) {
  const { name, category, tiers = [] } = parseBody(event);
  if (!name || !category) return err(400, "name and category are required");
  const now  = new Date().toISOString();
  const deal = { dealId: randomUUID(), name, category, tiers, active: true, createdAt: now, updatedAt: now };
  await ddb.send(new PutCommand({ TableName: DEALS_TABLE, Item: deal }));
  return created({ deal });
}

async function updateDeal(event, dealId) {
  const { name, category, tiers, active } = parseBody(event);
  const { Item } = await ddb.send(new GetCommand({ TableName: DEALS_TABLE, Key: { dealId } }));
  if (!Item) return err(404, "Deal not found");

  const expParts = [], expNames = {}, expValues = {};
  if (name     !== undefined) { expParts.push("#n=:n"); expNames["#n"]="name";     expValues[":n"]=name; }
  if (category !== undefined) { expParts.push("#c=:c"); expNames["#c"]="category"; expValues[":c"]=category; }
  if (tiers    !== undefined) { expParts.push("#t=:t"); expNames["#t"]="tiers";    expValues[":t"]=tiers; }
  if (active   !== undefined) { expParts.push("#a=:a"); expNames["#a"]="active";   expValues[":a"]=active; }
  if (!expParts.length) return ok({ deal: Item });

  expParts.push("#u=:u"); expNames["#u"]="updatedAt"; expValues[":u"]=new Date().toISOString();
  const { Attributes } = await ddb.send(new UpdateCommand({
    TableName: DEALS_TABLE, Key: { dealId },
    UpdateExpression: `SET ${expParts.join(",")}`,
    ExpressionAttributeNames: expNames, ExpressionAttributeValues: expValues,
    ReturnValues: "ALL_NEW",
  }));
  return ok({ deal: Attributes });
}

async function deleteDeal(dealId) {
  await ddb.send(new DeleteCommand({ TableName: DEALS_TABLE, Key: { dealId } }));
  return ok({ deleted: true });
}
