# TenderPing

Small businesses text **START** to a phone number. TenderPing learns what they do and where they work, then texts back open public tenders: title, buyer, value, deadline, and a link. New matches go out as a daily note or right away.

Commands: `START`, `STOP`, `MORE`, `CHANGE`, `HELP`, plus `NOW` or `8am` for alert timing.

This is a Merry Shipmas 2026 project (Linq “One Text Away”, Nebius “Run it on open models”). The companion page is public. There is no login.

## How it works

1. Someone texts the Linq number first. The one-tap link is `sms:+E164?&body=START`, which avoids Linq error 2008.
2. `POST /webhooks/linq` checks the Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`, 300-second replay window) and answers immediately.
3. The reply is built after that ack. One short Nebius call turns the text into keywords and codes and writes the opening sentence. Tender lines always come from the data, not from the model.
4. With no `NEBIUS_API_KEY`, the same path uses a deterministic matcher. The badge says **offline fallback**. It does not invent a model name or a latency.
5. A scheduler sends daily digests at the hour the person chose, and instant alerts when new notices show up. `POST /api/cron/digest` does the same tick when `CRON_SECRET` is set.

## Architecture

One Node process (Hono).

- `src/brain.ts` is the conversation used by Linq and by `POST /api/brain`.
- `src/mind.ts` calls `nebius-open/ts/nebius.ts` (`completeWithNebius`). The model id and base URL come from the environment. Prompts are short and `max_tokens` is 120 so a fast instruct model can finish inside 2 seconds. The call aborts at 2 seconds and falls back.
- `nebius-open/ts/` is the Merry Shipmas Nebius drop-in (`nebius.ts`, `badge-helper.ts`, `NebiusModelBadge.tsx`) plus its smoke test.
- `src/tenders.ts` is the only tender-data door (`TenderSource`). The default source is `fixtures/sample-tenders.json` (200 sample notices from SAM.gov, Find a Tender, Contracts Finder, TED, and AusTender). `TENDERS_DB_PATH` switches to the TenderKite SQLite adapter.
- `src/store.ts` is the app SQLite database: users, preferences, turns, sent-alert dedupe, webhook ids, and the last brain badge.
- `GET /` is the companion page. It includes `/u.js` when `MS_PROJECT_ID` is set.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | Companion page |
| GET | `/api/health` | Status JSON |
| GET | `/api/turns` | Last 5 turns, phones and emails redacted |
| POST | `/api/brain` | `{ "message": "START", "sessionId": "judge" }` runs the same brain. Rate-limited. |
| POST | `/webhooks/linq` | Linq inbound webhook |
| POST | `/api/cron/digest` | Optional digest tick. Header `x-cron-secret`. |

## Environment

Copy `.env.example` to `.env`. Andrius needs to supply the secrets. The model id in the example is already set.

| Variable | Required | Purpose |
| --- | --- | --- |
| `LINQ_API_KEY` | to send texts | Linq Partner API bearer token |
| `LINQ_WEBHOOK_SECRET` | to receive texts | Standard Webhooks secret (`whsec_...`) |
| `LINQ_PHONE_NUMBER` | for the one-tap button | E.164, such as `+15551234567` |
| `NEBIUS_API_KEY` | for live model calls | Token Factory key. Blank = offline fallback |
| `NEBIUS_BASE_URL` | yes in the example | `https://api.tokenfactory.nebius.com/v1` |
| `NEBIUS_MODEL_ID` | yes in the example | `Qwen/Qwen3-30B-A3B-Instruct-2507` |
| `MS_PROJECT_ID` | for telemetry | Merry Shipmas project id. Blank = no-op |
| `MS_INGEST_KEY` | for telemetry | Server-side ingest key. Never put this in the page |
| `TENDERS_DB_PATH` | no | TenderKite nightly SQLite backup |
| `CRON_SECRET` | no | Protects `POST /api/cron/digest` |
| `PORT` | no | Default `3000` |
| `APP_DB_PATH` | no | Default `data/app.db` |
| `DEFAULT_DIGEST_TZ` | no | IANA zone for digest hours. Default `UTC` |
| `DIGEST_SCHEDULER` | no | `0` turns the in-process job off |
| `TRUST_PROXY` | no | `1` behind nginx so rate limits use `X-Forwarded-For` |

`TENDER_TABLE` and `TENDER_COL_*` remap the backup if its column names differ. Identifiers are checked before they touch SQL. The backup is opened read-only.

Nebius: `Qwen/Qwen3-30B-A3B-Instruct-2507` is a non-thinking model, about 1.1 seconds for a short JSON extraction. Do not switch to a thinking model such as `nvidia/Nemotron-3_5-Lightning`. Those models print their reasoning, burn the token budget, and miss the 2 second aim. The TypeScript client never contains a model id literal.

## Local run

```bash
npm install
cp .env.example .env
npm test
npm run simulate
npm run dev
```

`npm run simulate` runs START → “commercial cleaning, Texas” → MORE → STOP on the sample data with no keys.

`npm run test:nebius` is the starter smoke test (`nebius-open/ts/smoke.test.ts`). `npm test` runs it too.

Regenerate the fixture with `npm run fixture`.

## Linq

1. Claim a sandbox number at https://linqapp.com/s/events/merry-shipmas
2. Put the API key, the `whsec_` signing secret, and the E.164 number in `.env`.
3. Subscribe `message.received` to `https://YOUR_HOST/webhooks/linq`.
4. The page button must be `sms:+YOUR_NUMBER?&body=START` so the person texts first.

Docs: https://docs.linqapp.com/channel/imessage/llms.txt and https://github.com/linq-team/ai-agent-example

## Nebius

1. Create a key at https://tokenfactory.nebius.com
2. Keep `NEBIUS_BASE_URL=https://api.tokenfactory.nebius.com/v1`
3. Keep `NEBIUS_MODEL_ID=Qwen/Qwen3-30B-A3B-Instruct-2507` unless the live catalog retires it. If you change it, pick another non-thinking instruct model.
4. The companion page badge shows `model`, `latencyMs`, and `tokensPerSec` from the last real Token Factory response, via `renderNebiusBadgeHtml`.

## Deploy

Do not commit `.env`. The process listens on `PORT` (3000).

### VPS (Node behind nginx)

```bash
npm ci
npm run fixture   # fixtures are already in the repo; this refreshes them
```

systemd unit:

```
[Service]
WorkingDirectory=/opt/tenderping
EnvironmentFile=/opt/tenderping/.env
ExecStart=/usr/bin/node --experimental-strip-types src/index.ts
Restart=on-failure
```

nginx:

```
server {
  listen 443 ssl;
  server_name example.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
}
```

Set `TRUST_PROXY=1`. Point the Linq subscription at `https://example.com/webhooks/linq`. Optional crontab:

```
* * * * * curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://example.com/api/cron/digest
```

The in-process scheduler already runs every minute. The cron route is there if you run more than one instance and set `DIGEST_SCHEDULER=0` on all but one, or on all of them and use cron only.

### Docker, Fly, Railway

```bash
docker build -t tenderping .
docker run --env-file .env -p 3000:3000 -v tenderping-data:/app/data tenderping
```

Keep the sample files in the image (`fixtures/`). The volume is only for `data/app.db`. Set `APP_DB_PATH=/app/data/app.db`.

Fly:

```bash
fly launch --no-deploy --dockerfile Dockerfile
fly secrets set LINQ_API_KEY=... LINQ_WEBHOOK_SECRET=... LINQ_PHONE_NUMBER=... NEBIUS_API_KEY=... NEBIUS_BASE_URL=https://api.tokenfactory.nebius.com/v1 NEBIUS_MODEL_ID=Qwen/Qwen3-30B-A3B-Instruct-2507 MS_PROJECT_ID=... MS_INGEST_KEY=...
fly deploy
```

Railway: new project from this repo, Dockerfile build, same env vars, then a public HTTPS domain for the webhook.

## Built during Merry Shipmas 2026

Built 12–20 Dec 2026 by Andrius (GitHub kolibrizas), solo, for NERDCONF Merry Shipmas.

The application code was written during the event. It uses Node.js 22, TypeScript, Hono, and SQLite (`node:sqlite`). The Nebius client, badge helper, React badge, and smoke test are the `nebius-open/ts` drop-in from [github.com/nerdconf/shipmas-starter](https://github.com/nerdconf/shipmas-starter). Linq signing and send shapes follow the current Linq docs and the [ai-agent example](https://github.com/linq-team/ai-agent-example).

AI tools: Cursor Grok 4.7 (cloud agent) wrote this v1.

Tender data in the repo is a fake-but-plausible sample so the demo runs without the real database. Live notices are meant to come from Andrius’s existing TenderKite nightly SQLite backup via `TENDERS_DB_PATH`. That backup is not in this repo. Its schema is not mapped yet; the adapter is the seam.

## Tests

```bash
npm test
npm run simulate
```
