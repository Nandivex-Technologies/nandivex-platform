# Deploying the API

The web app deploys through the `deploy-web` job in CI (see below). The API runs in Docker on the
AWS app server (`nandivex-app`, a t4g.small shared only with the company website) and is deployed by `.github/workflows/deploy-api.yml`.

## What happens on a merge

1. A push to `main` that changes `api/**` (or the workflow itself) starts **Deploy API**. You can also start it
   by hand from the Actions tab (it must run on `main`).
2. The job signs in to AWS with GitHub OIDC (no stored keys) as the role `nandivex-api-github-deploy`.
3. It asks the server, through Systems Manager, to run the document `nandivex-api-deploy` with the commit SHA.
4. On the server the document: tags the running image as `nandivex-api:prev`, fast-forwards `/opt/nandivex/src` to
   the commit, builds the image, applies database migrations (`prisma migrate deploy`), restarts the container, and
   waits for `http://127.0.0.1:4010/health`. If the build, a migration or the health check fails it puts
   `nandivex-api:prev` back and exits with an error, so the job goes red and the old version keeps serving.
5. The job prints the server output and finally checks `https://app.nandivex.com/api/health`.

If the server is already at or past the commit, the document says "Already deployed" and does nothing.
Only API changes deploy the API.

**Migrations run on every deploy, before the restart.** Keep them backward compatible (add tables and columns, do not
drop or rename what the previous version still uses): if the new version then fails its health check, the old image is
put back but the database stays migrated, and the old code must still work against it.

## What exists in AWS (account 143920986615, region ap-south-1)

| Thing | Name |
|---|---|
| SSM command document | `nandivex-api-deploy` (a copy of it is `deploy/nandivex-api-deploy.ssm.json`) |
| IAM role for GitHub | `nandivex-api-github-deploy` |
| OIDC provider | `token.actions.githubusercontent.com` (already used by other projects) |

The role can be assumed only by this repository's `main` branch. Its only rights are `ssm:SendCommand` on that one
document and that one instance, and reading command results. It cannot run any other command on the server.

## NandiRank payments in the portal

The **Payments** page asks NandiRank for its payments. Both sides need the same random key (32 characters or more):

1. NandiRank: the SSM SecureString `/parakh/production/PORTAL_SUMMARY_KEY` (its next deploy puts it in `.env`).
2. Portal: the line `NANDIRANK_SUMMARY_KEY=<the same key>` in `/opt/nandivex/.env`, then `docker compose up -d`.

Until both are set the page says NandiRank is not connected.

## Database CPU, memory and disk on the Control center

These come from each Supabase project's Metrics API, which needs that project's own **secret key** (Project Settings →
API Keys; make a separate one named for metrics). A secret key can read and change everything in its project, so put it
only in `/opt/nandivex/.env` on the server, never in the repository or a chat:

```
SUPABASE_METRICS_PORTAL=<portal project ref>:sb_secret_...
SUPABASE_METRICS_NANDIRANK=<nandirank project ref>:sb_secret_...
```

Then `docker compose up -d` in `/opt/nandivex`. Without a line, that database shows a dash for CPU, RAM and disk.

## Container usage on the Control center

The containers on the Control center need one command on the app server, once (Session Manager), after the API is deployed:

```
sudo sh /opt/nandivex/src/deploy/container-stats.sh
```

It adds a systemd timer that hands `docker ps`, `docker stats` and the size of each folder in `/opt/web` to the portal
API every 15 seconds. The API gets no
access to Docker itself.

## Changing the deploy steps

Edit `deploy/nandivex-api-deploy.ssm.json`, then update the document in AWS (the repo copy is not applied by itself):

```bash
aws ssm update-document --name nandivex-api-deploy --document-version '$LATEST' \
  --document-format JSON --content file://deploy/nandivex-api-deploy.ssm.json
aws ssm update-document-default-version --name nandivex-api-deploy --document-version <new version>
```

## Rolling back by hand

On the server (`/opt/nandivex`): `docker tag nandivex-api:prev nandivex-api:local && docker compose up -d`.

## Publishing the web app

The frontend is static files that Caddy serves from `/opt/web/platform` on the app server (`app.nandivex.com`). The `deploy-web` job in CI builds on every merge to main, uploads `platform.tgz` to the files bucket and runs the fixed SSM document `nandivex-web-publish` (role `nandivex-web-github-deploy`).

## S3 totals in the Control center

The server role `nandivex-app` has the inline policy `nandivex-list-buckets`: `s3:ListAllMyBuckets`, and `s3:ListBucket`
on the buckets of this account. It lets the portal add up every bucket. This policy does not let it read, write or delete a file.
Without it the page shows only the two buckets the apps use.

## Restarting the server from the portal

The Founder and Co-Founder have a "Restart server" button on the server in the Control center. The API only writes a note inside its
own container; `deploy/container-stats.sh` on the host reads it within 15 seconds and reboots. It is refused when a
running container has no `restart: always` or `unless-stopped`, within 10 minutes of the last start, and when the host
is not reporting. No AWS permission is involved. Run `container-stats.sh` again after it changes.
