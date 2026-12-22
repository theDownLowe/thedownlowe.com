"""
Perforce server controller API (Lambda Function URL, Python 3.12).

  GET  /status   public   instance state, whether p4d is listening, shutoff time.
                          Adds superUser and password when x-admin-key is valid.
  POST /start    admin    start the EC2 instance
  POST /stop     admin    stop the EC2 instance (the OS stops p4d first)
  POST /config   admin    {"stopAfterHours": 0..24}  (0 disables the auto-stop)
  POST /extend   admin    start the auto-stop countdown over from now

CORS is handled by the Function URL configuration, not here.
"""
import hmac
import json
import os
import re
import socket
from datetime import datetime, timedelta, timezone

INSTANCE_ID = os.environ.get("INSTANCE_ID", "")
ADMIN_KEY = os.environ.get("ADMIN_KEY", "")
# Signed-in users reach this through API Gateway, which verifies the Cognito token
# before the request gets here. A user may manage the server if they are in
# the admin group or ALLOWED_GROUP. The shared admin key is a legacy fallback that
# stops working once LEGACY_KEYS is set to "off".
LEGACY_KEYS = os.environ.get("LEGACY_KEYS", "on") != "off"
ALLOWED_GROUPS = {"admin", os.environ.get("ALLOWED_GROUP", "server-p4")}
HOSTNAME = os.environ.get("SERVER_HOSTNAME", "")
SUPER_USER = os.environ.get("SUPER_USER", "super")
PARAM_STOP_HOURS = os.environ.get("PARAM_STOP_HOURS", "/p4-thedownlowe/stop-after-hours")
PARAM_PASSWORD = os.environ.get("PARAM_PASSWORD", "/p4-thedownlowe/super-password")
PARAM_TIMER_STARTED = os.environ.get(
    "PARAM_TIMER_STARTED", PARAM_STOP_HOURS.rsplit("/", 1)[0] + "/timer-started")
DEFAULT_STOP_HOURS = int(os.environ.get("DEFAULT_STOP_HOURS", "4"))
P4_PORT = int(os.environ.get("P4_PORT", "1666"))
MAX_STOP_HOURS = 24

ec2 = ssm = None


def _aws():
    global ec2, ssm
    if ec2 is None:
        import boto3
        ec2 = boto3.client("ec2")
        ssm = boto3.client("ssm")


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
    # API Gateway renders list claims like "[admin server-p4]"
    return {g for g in re.split(r"[\s,\[\]]+", str(raw)) if g}


def key_ok(headers):
    if not LEGACY_KEYS:
        return False
    supplied = ""
    for key, value in (headers or {}).items():
        if key.lower() == "x-admin-key" and isinstance(value, str):
            supplied = value
            break
    if not ADMIN_KEY or not supplied:
        return False
    return hmac.compare_digest(supplied.encode(), ADMIN_KEY.encode())


def is_admin(event, headers):
    return bool(jwt_groups(event) & ALLOWED_GROUPS) or key_ok(headers)


def read_json(event):
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        import base64
        raw = base64.b64decode(raw).decode()
    try:
        data = json.loads(raw) if raw else {}
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _missing(err):
    if type(err).__name__ == "ParameterNotFound":
        return True
    response = getattr(err, "response", None)
    if isinstance(response, dict):
        return response.get("Error", {}).get("Code") == "ParameterNotFound"
    return False


def get_stop_hours():
    try:
        raw = ssm.get_parameter(Name=PARAM_STOP_HOURS)["Parameter"]["Value"]
        value = int(str(raw).strip())
    except Exception as e:
        if not _missing(e):
            print("stop-after-hours read failed:", type(e).__name__)
        return DEFAULT_STOP_HOURS
    if isinstance(value, bool) or not 0 <= value <= MAX_STOP_HOURS:
        return DEFAULT_STOP_HOURS
    return value


def get_password():
    try:
        return ssm.get_parameter(Name=PARAM_PASSWORD)["Parameter"]["Value"]
    except Exception as e:
        if not _missing(e):
            print("password read failed:", type(e).__name__)
        return None


def as_datetime(value):
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    return None


def get_timer_started():
    try:
        raw = ssm.get_parameter(Name=PARAM_TIMER_STARTED)["Parameter"]["Value"]
    except Exception as e:
        if not _missing(e):
            print("timer-started read failed:", type(e).__name__)
        return None
    return as_datetime(raw)


def stops_at(launch, hours, extended=None):
    """ISO time the watchdog will power the instance off, or None when auto-stop is off."""
    launch = as_datetime(launch)
    extended = as_datetime(extended)
    if launch is None or not isinstance(hours, int) or isinstance(hours, bool) or hours <= 0:
        return None
    anchor = extended if extended is not None and extended > launch else launch
    return (anchor + timedelta(hours=hours)).isoformat()


def describe():
    found = ec2.describe_instances(InstanceIds=[INSTANCE_ID])
    return found["Reservations"][0]["Instances"][0]


def p4d_listening(ip, port=None, timeout=3):
    if not ip:
        return False
    try:
        with socket.create_connection((ip, port or P4_PORT), timeout=timeout):
            return True
    except OSError:
        return False


def address():
    return "ssl:%s:%d" % (HOSTNAME, P4_PORT) if HOSTNAME else ""


def status(admin):
    inst = describe()
    state = inst["State"]["Name"]
    hours = get_stop_hours()
    launch = inst.get("LaunchTime") if state == "running" else None
    body = {
        "state": state,
        "address": address(),
        "hostname": HOSTNAME,
        "p4dUp": False,
        "stopAfterHours": hours,
        "stopsAt": stops_at(launch, hours, get_timer_started() if launch else None),
        "launchTime": as_datetime(launch).isoformat() if launch else None,
        "authorized": admin,
    }
    if state == "running" and p4d_listening(inst.get("PublicIpAddress")):
        body["p4dUp"] = True
    if admin:
        body["superUser"] = SUPER_USER
        body["password"] = get_password()
    return respond(200, body)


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


def valid_hours(value):
    return isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= MAX_STOP_HOURS


def extend():
    inst = describe()
    state = inst["State"]["Name"]
    if state != "running":
        return respond(409, {"message": "instance is %s" % state})
    hours = get_stop_hours()
    if hours <= 0:
        return respond(409, {"message": "auto-stop is off"})
    now = datetime.now(timezone.utc).replace(microsecond=0)
    ssm.put_parameter(Name=PARAM_TIMER_STARTED, Value=now.isoformat(), Type="String", Overwrite=True)
    return respond(200, {
        "message": "extended",
        "stopsAt": stops_at(inst.get("LaunchTime"), hours, now),
    })


def config(event):
    body = read_json(event)
    value = (body or {}).get("stopAfterHours")
    if not valid_hours(value):
        return respond(400, {"message": "stopAfterHours must be a whole number from 0 to %d" % MAX_STOP_HOURS})
    ssm.put_parameter(Name=PARAM_STOP_HOURS, Value=str(value), Type="String", Overwrite=True)
    return respond(200, {"message": "saved", "stopAfterHours": value})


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
        # /status is public; /admin/status sits behind the token check and adds the
        # private fields (and "authorized": true) for permitted users.
        if method == "GET" and path in ("/", "/status", "/admin/status"):
            return status(admin)
        if method == "POST" and path in ("/start", "/stop", "/config", "/extend"):
            if not admin:
                # 403: signed in but not allowed. 401: no usable credentials.
                return respond(403 if jwt_claims(event) else 401, {"message": "not allowed" if jwt_claims(event) else "unauthorized"})
            if path == "/start":
                return start()
            if path == "/stop":
                return stop()
            if path == "/extend":
                return extend()
            return config(event)
        return respond(404, {"message": "not found"})
    except Exception as e:
        print("error:", type(e).__name__)
        return respond(500, {"message": "server error"})
