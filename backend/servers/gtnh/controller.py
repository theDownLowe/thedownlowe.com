"""
GTNH server controller API (AWS Lambda Function URL, Python 3.12).

  GET  /status   public   instance state, players online (+names), AFK timeout.
                          Adds "authorized": true when a valid x-admin-key header is sent.
  POST /start    admin    start the EC2 instance
  POST /stop     admin    stop the EC2 instance (OS shuts down gracefully, world is saved)
  POST /config   admin    {"afkTimeoutMinutes": 0..1440}  (0 disables the AFK kick)

  Discord interactions are Ed25519-signed POSTs. /start-minecraft from
  DISCORD_GUILD_ID starts the instance; the admin key is not used. Stop and
  config stay on the controller page.

CORS is handled by the Function URL configuration, not here.
"""
import base64
import hmac
import json
import os
import re
import socket
import struct
import time

INSTANCE_ID = os.environ.get("INSTANCE_ID", "")
ADMIN_KEY = os.environ.get("ADMIN_KEY", "")
# Signed-in users reach this through API Gateway, which verifies the Cognito token
# before the request gets here. A user may manage the server if they are in
# the admin group or ALLOWED_GROUP. The shared admin key is a legacy fallback that
# stops working once LEGACY_KEYS is set to "off".
LEGACY_KEYS = os.environ.get("LEGACY_KEYS", "on") != "off"
ALLOWED_GROUPS = {"admin", os.environ.get("ALLOWED_GROUP", "server-gtnh")}
HOSTNAME = os.environ.get("SERVER_HOSTNAME", "")
PARAM_AFK = os.environ.get("PARAM_AFK", "/gtnh-minecraft/afk-timeout-minutes")
DEFAULT_AFK = int(os.environ.get("DEFAULT_AFK_MINUTES", "30"))
MC_PORT = 25565
DISCORD_PUBLIC_KEY = os.environ.get("DISCORD_PUBLIC_KEY", "")
DISCORD_GUILD_ID = os.environ.get("DISCORD_GUILD_ID", "")
DISCORD_COMMAND = "start-minecraft"
CONTROLLER_URL = "https://thedownlowe.com/servers/minecraft-gtnh"

ec2 = ssm = None


def _aws():
    global ec2, ssm
    if ec2 is None:
        import boto3
        ec2 = boto3.client("ec2")
        ssm = boto3.client("ssm")


# ------------------------------------------------------------------ Minecraft server list ping

def _varint(n):
    out = b""
    while True:
        b = n & 0x7F
        n >>= 7
        out += bytes([b | (0x80 if n else 0)])
        if not n:
            return out


def _recv_exact(sock, n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("closed")
        buf += chunk
    return buf


def _read_varint(sock):
    result = shift = 0
    while True:
        b = _recv_exact(sock, 1)[0]
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result
        shift += 7
        if shift > 35:
            raise ValueError("varint too long")


def ping(host, port, timeout=3):
    with socket.create_connection((host, port), timeout=timeout) as s:
        s.settimeout(timeout)
        h = host.encode()
        hs = b"\x00" + _varint(5) + _varint(len(h)) + h + struct.pack(">H", port) + _varint(1)
        s.sendall(_varint(len(hs)) + hs + b"\x01\x00")
        length = _read_varint(s)
        if length > 4_000_000:
            raise ValueError("response too large")
        data = _recv_exact(s, length)
    i = 0
    while data[i] & 0x80:
        i += 1
    i += 1
    j = i
    while data[j] & 0x80:
        j += 1
    j += 1
    return json.loads(data[j:].decode("utf-8"))


def summarize(status):
    p = status.get("players", {})
    names = [x.get("name") for x in p.get("sample", []) if x.get("name")]
    return {"online": int(p.get("online", 0)), "max": int(p.get("max", 0)), "names": names}


# ------------------------------------------------------------------ helpers

def get_afk():
    try:
        return int(ssm.get_parameter(Name=PARAM_AFK)["Parameter"]["Value"])
    except ssm.exceptions.ParameterNotFound:
        return DEFAULT_AFK
    except (ValueError, KeyError):
        return DEFAULT_AFK


def describe():
    r = ec2.describe_instances(InstanceIds=[INSTANCE_ID])
    return r["Reservations"][0]["Instances"][0]


def respond(code, body):
    return {
        "statusCode": code,
        "headers": {"content-type": "application/json", "cache-control": "no-store"},
        "body": json.dumps(body),
    }


def jwt_claims(event):
    """Claims API Gateway verified from the caller's token ({} for anything else)."""
    ctx = event.get("requestContext") or {}
    return ((ctx.get("authorizer") or {}).get("jwt") or {}).get("claims") or {}


def jwt_groups(event):
    raw = jwt_claims(event).get("cognito:groups", "")
    if isinstance(raw, list):
        return {str(g) for g in raw}
    # API Gateway renders list claims like "[admin server-gtnh]"
    return {g for g in re.split(r"[\s,\[\]]+", str(raw)) if g}


def key_ok(headers):
    if not LEGACY_KEYS:
        return False
    supplied = (headers or {}).get("x-admin-key", "")
    return bool(ADMIN_KEY) and hmac.compare_digest(supplied.encode(), ADMIN_KEY.encode())


def is_admin(event, headers):
    return bool(jwt_groups(event) & ALLOWED_GROUPS) or key_ok(headers)


def raw_body(event):
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        return base64.b64decode(raw)
    return raw.encode() if isinstance(raw, str) else raw


def header(headers, name):
    wanted = name.lower()
    for key, value in (headers or {}).items():
        if key.lower() == wanted and isinstance(value, str):
            return value
    return ""


def verify_discord(headers, body):
    """True when the body carries a current Discord interaction signature."""
    signature = header(headers, "x-signature-ed25519")
    timestamp = header(headers, "x-signature-timestamp")
    if not (DISCORD_PUBLIC_KEY and signature and timestamp):
        return False
    try:
        if abs(time.time() - int(timestamp)) > 5 * 60:
            return False
        from nacl.signing import VerifyKey
        VerifyKey(bytes.fromhex(DISCORD_PUBLIC_KEY)).verify(timestamp.encode() + body, bytes.fromhex(signature))
        return True
    except Exception as e:
        if isinstance(e, ImportError):
            print("discord verify import failed:", repr(e))
        return False


def discord_message(content, ephemeral=False):
    data = {"content": "%s\n%s WOOF!" % (content, CONTROLLER_URL)}
    if ephemeral:
        data["flags"] = 64
    return respond(200, {"type": 4, "data": data})


def probe_minecraft(inst, timeout=3):
    """The controller page's `server.up` check.

    The instance state stays 'running' while the modpack is loading. The page only shows
    Online once a server-list ping reports a real max-players (or someone already online).
    """
    ip = inst.get("PublicIpAddress")
    if inst["State"]["Name"] != "running" or not ip:
        return None
    try:
        st = ping(ip, MC_PORT, timeout=timeout)
        players = summarize(st)
    except Exception:
        return None
    if players["max"] > 0 or players["online"] > 0:
        return {"players": players, "version": (st.get("version") or {}).get("name")}
    return None


def discord_start_text():
    inst = describe()
    state = inst["State"]["Name"]
    address = HOSTNAME or "the server address"
    # Same phases as the controller page. A short ping keeps the reply inside Discord's
    # 3-second limit when Minecraft is not answering.
    if state == "running" and probe_minecraft(inst, timeout=2):
        return "The server is already running at %s." % address
    if state == "running":
        return "The server is still starting. It will be joinable at %s in a few minutes." % address
    message = json.loads(start()["body"]).get("message", "")
    if message == "starting":
        return "Starting the server. It will be joinable at %s in a few minutes." % address
    if message == "already starting":
        return "The server is already starting. It will be joinable at %s in a few minutes." % address
    if message:
        return message[0].upper() + message[1:]
    return "Couldn't start the server."


def discord_interaction(event, headers):
    body = raw_body(event)
    if not verify_discord(headers, body):
        return respond(401, {"message": "invalid request signature"})
    try:
        data = json.loads(body.decode() or "{}")
    except ValueError:
        return respond(400, {"message": "bad request"})
    if not isinstance(data, dict):
        return respond(400, {"message": "bad request"})
    if data.get("type") == 1:  # PING, sent when the interactions URL is saved
        return respond(200, {"type": 1})
    try:
        name = (data.get("data") or {}).get("name")
        if data.get("type") != 2 or name != DISCORD_COMMAND:
            return discord_message("Unknown command.", ephemeral=True)
        if not DISCORD_GUILD_ID or str(data.get("guild_id") or "") != DISCORD_GUILD_ID:
            return discord_message("This server can't start the Minecraft server.", ephemeral=True)
        return discord_message(discord_start_text())
    except Exception as e:
        print("discord error:", repr(e))
        return discord_message("Couldn't start the server. Try again in a minute.", ephemeral=True)


def read_json(event):
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode()
    try:
        data = json.loads(raw) if raw else {}
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


# ------------------------------------------------------------------ routes

def status(admin):
    inst = describe()
    state = inst["State"]["Name"]
    out = {
        "state": state,
        "address": HOSTNAME,
        "instanceType": inst.get("InstanceType"),
        "launchTime": inst["LaunchTime"].isoformat() if state == "running" and "LaunchTime" in inst else None,
        "afkTimeoutMinutes": get_afk(),
        "server": {"up": False, "players": None, "version": None},
        "authorized": admin,
    }
    mc = probe_minecraft(inst)
    if mc:
        out["server"] = {"up": True, "players": mc["players"], "version": mc["version"]}
    return respond(200, out)


def start():
    state = describe()["State"]["Name"]
    if state in ("running", "pending"):
        return respond(200, {"message": "already running" if state == "running" else "already starting"})
    if state != "stopped":
        return respond(409, {"message": "instance is %s, try again in a minute" % state})
    ec2.start_instances(InstanceIds=[INSTANCE_ID])
    return respond(200, {"message": "starting"})


def stop():
    state = describe()["State"]["Name"]
    if state in ("stopped", "stopping"):
        return respond(200, {"message": "already " + state})
    if state not in ("running", "pending"):
        return respond(409, {"message": "instance is %s" % state})
    ec2.stop_instances(InstanceIds=[INSTANCE_ID])
    return respond(200, {"message": "stopping"})


def config(event):
    body = read_json(event)
    value = (body or {}).get("afkTimeoutMinutes")
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 1440:
        return respond(400, {"message": "afkTimeoutMinutes must be a whole number from 0 to 1440"})
    ssm.put_parameter(Name=PARAM_AFK, Value=str(value), Type="String", Overwrite=True)
    return respond(200, {"message": "saved", "afkTimeoutMinutes": value})


def handler(event, context):
    _aws()
    http = event.get("requestContext", {}).get("http", {})
    method = http.get("method", "GET")
    # behind API Gateway the path carries the /servers/<name> prefix
    path = re.sub(r"^/servers/[a-z0-9-]+", "", event.get("rawPath") or "/")
    path = path.rstrip("/") or "/"
    headers = event.get("headers") or {}
    admin = is_admin(event, headers)

    if method == "OPTIONS":
        return {"statusCode": 204, "body": ""}
    try:
        if header(headers, "x-signature-ed25519"):
            return discord_interaction(event, headers)
        # /status is public; /admin/status sits behind the token check and reports
        # "authorized": true for permitted users.
        if method == "GET" and path in ("/", "/status", "/admin/status"):
            return status(admin)
        if method == "POST" and path in ("/start", "/stop", "/config"):
            if not admin:
                # 403: signed in but not allowed. 401: no usable credentials.
                return respond(403 if jwt_claims(event) else 401, {"message": "not allowed" if jwt_claims(event) else "unauthorized"})
            if path == "/start":
                return start()
            if path == "/stop":
                return stop()
            return config(event)
        return respond(404, {"message": "not found"})
    except Exception as e:  # never leak internals to the browser
        print("error:", repr(e))
        return respond(500, {"message": "server error"})
