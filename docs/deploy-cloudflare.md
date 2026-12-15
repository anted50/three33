# Deploying to Cloudflare Workers

The whole app is one Worker: TanStack Start's SSR and server functions, the
`/api/v1` routes, the static assets in `public/` and the client bundle, plus
three Cron Triggers. The database is Cloudflare D1. Configuration lives in
[`wrangler.jsonc`](../wrangler.jsonc).

## What it is made of

| Concern | Locally (`npm run dev`) | Deployed |
|---|---|---|
| Server runtime | workerd, via `@cloudflare/vite-plugin` | Cloudflare Workers — the same runtime |
| Database | D1 as a SQLite file in `.wrangler/state` | **D1**, bound as `DB` |
| Static files | served by Vite | Workers static assets (`public/` + the hashed bundle) |
| Scheduled jobs | `/cdn-cgi/handler/scheduled?cron=…` to fire one | **Cron Triggers**, see below |
| Config | `.dev.vars` (else `.env`) | `vars` in wrangler.jsonc + **secrets** |
| Object storage | none — images are static files in `public/` | still none |

## First deploy

The order matters. Cloudflare runs the Worker's startup code when it is
uploaded, and the Worker refuses to start without its required secrets
(`src/lib/server/env.ts`) — so the secrets go in **before** the first
deploy, or the upload is rejected with "Invalid environment configuration".

```bash
npx wrangler login

# 1. secrets — the first `secret put` offers to create the Worker; say yes
npx wrangler secret put QPAY_USERNAME
npx wrangler secret put QPAY_PASSWORD
npx wrangler secret put QPAY_INVOICE_CODE
npx wrangler secret put QPAY_CALLBACK_SECRET     # openssl rand -base64 48
npx wrangler secret put RESEND_API_KEY           # for any email at all
npx wrangler secret put JOBS_API_TOKEN           # openssl rand -hex 32, optional
npx wrangler secret put VAPID_PUBLIC_KEY         # npm run vapid-keys, for admin notifications
npx wrangler secret put VAPID_PRIVATE_KEY        # the same run's private key

# 2. the code
npm run deploy

# 3. the tables
npm run db:migrate:remote

# 4. the first admin, so someone can sign in
npm run admin:add -- you@three33barber.com "Your Name" --remote
```

**Admin notifications** (new bookings, the next client) need the two VAPID
keys above: one pair per environment, made once with `npm run vapid-keys`.
Without them the admin's Мэдэгдэл card says notifications aren't set up,
and the server logs each notification instead. On the barber's iPad: open
the admin in Safari, Share → Add to Home Screen, open it from that icon,
then Тохиргоо → Мэдэгдэл асаах. A Safari tab can't receive them, and
neither can a LAN address like `http://192.168.…`: push needs HTTPS, so
test on staging, not a local dev server.

The D1 databases already exist (`database_id` in `wrangler.jsonc`), both in
Asia-Pacific. On a new account, create them first with the location hint —
`npx wrangler d1 create three33 --location apac` (and `three33-staging`) —
and put the ids in `wrangler.jsonc`. Don't let `wrangler deploy` create one
for you: it picks a region near *you*, not near the customers, and a D1's
region can't be changed afterwards.

The Worker answers on `https://three33.<your-subdomain>.workers.dev`. Set
`APP_URL` in `wrangler.jsonc` `vars` to that address (or the custom domain,
once attached — see below) and deploy again.

The database starts **empty**: no products, no categories, no orders. That
is the intended state for now — data comes later, from an import into D1.
`npm run db:seed` only ever writes to the local D1.

## Staging

A second Worker, `three33-staging`, defined under `env.staging` in
`wrangler.jsonc`, at https://staging.three33barber.com.

```bash
npm run deploy:staging          # build with CLOUDFLARE_ENV=staging, then deploy
npm run db:migrate:staging      # migrations for staging's database
npx wrangler secret put NAME --env staging
```

- **Build-time environment.** The Cloudflare Vite plugin picks the
  environment when building (`CLOUDFLARE_ENV`, set by `scripts/build.mjs
  --env staging`) and writes that environment's flattened config into
  `dist/server`. `wrangler deploy --env staging` on its own does not switch
  environments; always deploy staging through `npm run deploy:staging`.
- **Other wrangler commands** (`secret`, `d1`) read `wrangler.jsonc`
  directly — production by default, staging only with `--env staging`.
- **Its own database**, `three33-staging`, separate from production's.
  Migrate both when the schema changes: `npm run db:migrate:staging`, then
  `npm run db:migrate:remote`. Admins are per database:
  `npm run admin:add -- <email> --staging`.
- **No crons** on staging (`triggers.crons: []`). Expired unpaid holds
  don't need one: they are retired (invoice cancelled, slot freed) when
  someone next lists free times or books. Other jobs run by hand:
  `npm run job -- <name> --url <staging url>`.
- **First deploy.** `secret put --env staging` refuses until the Worker
  exists, and the Worker can't be uploaded without its secrets — so the first
  deploy carries them in a file: put them in `staging.secrets.env`
  (gitignored via `*.secrets.env`), run
  `npm run deploy:staging -- --secrets-file staging.secrets.env`, then delete
  the file. Later secret changes go through `secret put --env staging`.

## Continuous deployment

Day to day, nobody runs `npm run deploy`: GitHub Actions does
(`.github/workflows/ci.yml`). Every pull request and push runs the `verify`
job; a push to `staging` then runs `db:migrate:staging` + `deploy:staging`, a
push to `production` runs `db:migrate:remote` + `deploy`.

**Repository secrets** (GitHub → Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | an API token (below) |
| `CLOUDFLARE_ACCOUNT_ID` | the account id, `06b445c42dac3deb09b22b471c84787f` |
| `VITE_PUBLIC_POSTHOG_PROJECT_TOKEN`, `VITE_PUBLIC_POSTHOG_HOST` | PostHog's public values; baked into the client at build time |

**The API token** (Cloudflare dashboard → My Profile → API Tokens → Create
Token): the "Edit Cloudflare Workers" template, plus **Account → D1 → Edit**
for migrations, limited to this account and the `three33barber.com` zone. CI
never sees the app's own secrets — those live on the Workers.

**Before pushing**, `npm run verify` runs exactly what the `verify` job runs.
To have Cloudflare itself accept a build without making it live,
`npx wrangler versions upload` uploads an unpublished version with its own
preview URL.

**Rolling back**: `npx wrangler rollback` (add `--env staging` for staging)
returns a Worker to its previous version; D1 Time Travel
(`npx wrangler d1 time-travel restore <db> --timestamp=…`) returns a database
to any minute in the last 30 days.

## Configuration

Non-secret values are in `wrangler.jsonc` under `vars`, committed:

```
NODE_ENV=production
APP_URL=https://<your workers.dev host or custom domain>
QPAY_BASE_URL=https://merchant.qpay.mn/v2
EMAIL_FROM=Three33 Barbershop <noreply@three33barber.com>
```

Secrets are set with `npx wrangler secret put NAME` and never committed:

| Secret | Required | Notes |
|---|---|---|
| `QPAY_USERNAME`, `QPAY_PASSWORD`, `QPAY_INVOICE_CODE` | yes | production credentials — there is no QPay sandbox |
| `QPAY_CALLBACK_SECRET` | yes | ≥ 32 chars; signs our callback URLs |
| `RESEND_API_KEY` | for email | unset = no receipts and no admin login codes, silently |
| `JOBS_API_TOKEN` | no | ≥ 32 chars; enables `POST /api/v1/jobs/*` |
| `QPAY_EBARIMT_INVOICE_CODE` | no | VAT-enabled invoice code, requested from QPay |
| `STOREPAY_*` (six secrets) | for StorePay | `STOREPAY_BASE_URL` is a var in `wrangler.jsonc`; the other six (`APP_USERNAME`, `APP_PASSWORD`, `USERNAME`, `PASSWORD`, `STORE_ID`, `CALLBACK_SECRET`) are secrets. StorePay appears at checkout only when all seven exist. StorePay has no sandbox, so staging uses the same merchant credentials (its own callback secret) |
| `MONTHLY_ORDER_GOAL` | no | admin dashboard target, default 100 (a plain var is fine) |

The full list with explanations is [`.env.example`](../.env.example).

**`VITE_PUBLIC_POSTHOG_*` are build-time, not runtime.** Vite bakes them into
the client bundle when `npm run deploy` builds, from the build machine's
environment or `.env` — setting them as Worker vars or secrets does nothing
for the browser. Build from a machine (or CI job) that has them.

`APP_URL` matters more than it looks: it builds the QPay callback URL. Point it
at the wrong host and payments still settle — the payment page polls
`payment/check` — but the callback never arrives and every order waits on the
hourly sweep instead. It also builds the receipt email's "view order" link.

`EMAIL_FROM` must be an address on a domain verified in Resend (SPF/DKIM);
Resend rejects an unverified sender outright (`Resend send failed (403)`).

## Custom domains

`three33barber.com` (with `www.` redirecting to it) is production and
`staging.three33barber.com` is staging, attached as Workers custom domains in
`wrangler.jsonc` (`routes` with `"custom_domain": true`). The zone is on the
same Cloudflare account, so a deploy creates the DNS records and certificates
itself — but Cloudflare refuses a hostname that already has a DNS record, so
an old record (say, one pointing at Railway) must be deleted first.

`APP_URL` must match the domain: it builds the QPay and StorePay callback URLs
and the links in emails. The `www` redirect lives in `src/server.ts`.

## Scheduled jobs

`triggers.crons` in `wrangler.jsonc` schedules them; `scheduled()` in
`src/server.ts` maps each expression to a job. Deploying is enough — there is
nothing else to create. Runs show up under the Worker's Logs (observability is
on) as `scheduled_job_finished` lines, and a failed run is marked failed in the
dashboard. See [scheduled-jobs.md](./scheduled-jobs.md).

## Migrations

```bash
npm run db:generate          # after editing src/db/schema.ts
npm run db:migrate           # local
npm run db:migrate:remote    # production, by hand (CI normally does this)
```

wrangler records applied migrations in the `d1_migrations` table, so they are
safe to re-run. CI applies the deployed environment's migrations right before
deploying its Worker, and a failed migration stops the deploy. Only a manual
`npm run deploy` needs `db:migrate:remote` run first.

## Things that are different from Postgres

D1 is SQLite. The code is written around three differences — read
[`src/db/atomic.ts`](../src/db/atomic.ts) before writing to the database:

- **No interactive transactions.** `db.transaction()` must never be called; D1
  rejects `BEGIN`. Writes that must land together go in one `atomic([...])`
  batch.
- **No row locks.** What `SELECT … FOR UPDATE` used to protect is re-checked
  inside the batch with `guard()`, which aborts the batch with an error code.
- **No EXCLUDE constraints.** Overlapping appointments and shifts are refused
  by triggers (`drizzle/0001_constraints.sql`), with the same error codes.

Case-insensitive matching (`LIKE`, `lower()`) is ASCII-only in SQLite, which is
why product search matches in JS — see `src/lib/server/products/queries.ts`.

## Limits worth knowing

- **Bundle size.** The Worker uploads at ~0.77 MB gzipped (`wrangler deploy
  --dry-run` shows it); the free plan allows 3 MB, paid 10 MB. The admin's
  order export writes .xlsx itself (`src/lib/server/admin/xlsx.ts`) with only
  fflate for the zipping, rather than carrying a spreadsheet library.
- **Request time.** A request has no wall-clock limit while it is waiting on
  I/O, but CPU time is capped (30 s by default on paid). The jobs are I/O-bound
  and well inside it.
- **D1 size.** 10 GB per database on paid plans — far beyond this shop.
