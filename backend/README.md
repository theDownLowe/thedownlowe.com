# Backend for thedownlowe.com

Everything here is deployed to AWS account `717051208649`, region `us-west-2`.

| Piece | What it is | Deploy |
|---|---|---|
| `auth/template.yaml` | Cognito user pool, web client, hosted login domain, permission groups | `aws cloudformation deploy --stack-name thedownlowe-auth --template-file backend\auth\template.yaml --region us-west-2 --parameter-overrides Mfa=ON` |
| `shared/cognito-jwt.mjs` | Verifies Cognito access tokens (no dependencies) | bundled into the Node Lambdas below |
| `../movies/index.mjs` | Movie Lounge API (`downlowe-api`) | `.\backend\deploy-lambda.ps1 -Function downlowe-api -Entry movies\index.mjs -Extra backend\shared\cognito-jwt.mjs` |
| `../jaxons-treasures/index.mjs` | Jaxon's Treasures API (`jaxons-treasures-api`) | same script, `-Function jaxons-treasures-api` |
| `servers/p4`, `servers/gtnh` | Server controllers | `.\backend\deploy-lambda.ps1 -Function <name> -Entry backend\servers\p4\controller.py -KeepExisting` |
| `admin/index.mjs` | User-management API (`downlowe-admin`), admins only | zip + `aws lambda update-function-code` |
| `finish-cutover.ps1` | Turns off the old passwords and shared admin keys | run once everything is verified |

## How login works
* Sign-in is Cognito's hosted page (OAuth code flow + PKCE). `/auth.js` runs it for every page.
* Permissions are **groups** on the user: `admin` (everything), `movies`, `jaxon-owner`, `server-gtnh`, `server-p4`.
* Every API checks the signed token itself. The server controllers and the admin API sit behind an API Gateway JWT authorizer
  (`/servers/<name>/...`, `/admin/api/...`); the Node APIs verify the token in code.
* Users are created by an admin only (`/admin/users/`). New users get a one-time password and must set up an authenticator app.

## Gotchas
* The old Movie Lounge users were carried over with their existing passwords (now hashed by Cognito). `kelby` and `josh` had passwords shorter than the 8-character minimum, so they get one-time passwords from `backend/auth/initial-passwords.local.txt` (git-ignored). Delete it once handed out.
* While `LEGACY_AUTH` / `LEGACY_KEYS` are not `off`, the old logins still work next to Cognito.
* `deploy-lambda.ps1` saves the previous code to `%TEMP%\<function>.previous.zip` for rollback.
