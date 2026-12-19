# Clean Haul (Saneamiento Verificado)

Costa Rica safely treats only **24.09%** of domestic wastewater (WHO 2024, SDG 6.3.1). Clean Haul provides two-party chain-of-custody records for septic hauling in Tamarindo: a haul turns **Verified** only when the treatment plant (PTAR) independently confirms the received volume.

**[Open live app (cleanhaul.tech)](https://cleanhaul.tech)** | **[Project website (ES/EN)](https://www.cleanhaul.tech)**

![Clean Haul end-to-end demo](assets/demo/demo-walkthrough.gif)

## Try it live in 30 seconds

No login, no install. All board rows are fictional sample data.

1. **Dispatch and close over WhatsApp:** open [`/plant`](https://cleanhaul.tech/plant), scroll to the WhatsApp simulator, send `PEDIR` to mint a live `Jxxx` haul, send `OK 4.4 J101` to confirm receipt, then send `VER J101`.
2. **Recover a geofence dispute:** on [`/plant`](https://cleanhaul.tech/plant), enter `4.4` m³ and demo gate PIN `3916`, confirm `H04`, and watch it flip from red `Disputed` to green `Verified` (`Dispute recovered`) on the board.
3. **Simulate a power cut:** toggle `Grid cut` on [`/plant`](https://cleanhaul.tech/plant), confirm an open haul, and watch the `1 in local queue` badge store the event in IndexedDB and drain automatically when you toggle it back off.

Fallback URLs: [app worker](https://clean-haul.danysh-3197.workers.dev) | [project site worker](https://clean-haul-site.danysh-3197.workers.dev)

## What it proves

### Live custody board
All four custody states are derived at read time from one append-only event log. Missing declared volume stays `Unknown` (never `0`), same-operator hauls carry an amber self-attested warning, and drop-offs outside the 500 m PTAR geofence flag `Disputed`.

![Clean Haul live board showing Verified, Same operator, Unknown volume, Disputed, and Requested states](assets/demo/board-states.png)

### Phone-first PWA (zero login, zero app store)
Three mobile roles (`Board`, `Driver`, `Plant`) share a single SPA with safe-area bottom navigation and local offline queueing.

![Clean Haul mobile views for Board, Driver, and Plant](assets/demo/mobile-pwa.png)

### Plant gate, offline queue, and WhatsApp simulator
Operators close open and disputed hauls with a 4-digit gate PIN, queue confirmations safely in IndexedDB during power cuts, and test the exact webhook command grammar (`SOLICITAR`/`PEDIR`, `OK`, `ESTADO`/`VER`) right on the page.

![Clean Haul Plant view showing open disputed haul, Grid cut offline queue, PIN entry, and WhatsApp simulator](assets/demo/plant-dispute-recovery.png)

### Compliance log (Decreto 39316-S, Art. 14)
Properties export printable, CSV, or JSON custody records. Reception timestamps stay blank (`—`) until the plant confirms receipt.

![Clean Haul Property view showing Art. 14 compliance log with JSON, CSV, and Print exports](assets/demo/property-bitacora.png)

## How custody state is derived

```mermaid
flowchart LR
  R["Requested"] -->|"picked_up"| P["Pendiente de PTAR"]
  P -->|"plant_ack within 15%"| V["Verified"]
  P -->|"dropoff > 500 m from PTAR"| D["Disputed (geofence)"]
  P -->|"plant_ack mismatch > 15%"| DM["Disputed (mismatch)"]
  D -->|"valid plant_ack within 15%"| VR["Verified (dispute recovered)"]
  DM -->|"valid plant_ack within 15%"| VR
```

- Drivers report hauls by WhatsApp text without installing an app or logging in.
- Missing values stay `Unknown`, and duplicate submissions preserve the original event via `idempotency_key`.
- `POST /api/debug` is intentionally public for live demos: it touches only fictional sample rows and contains no secrets or personal data.

## Repo layout

- `assets/demo/`: walkthrough GIF and screenshots embedded above.
- `web/`: Hono worker (API + Twilio webhook) with a Preact/Vite/Tailwind PWA frontend. Schema: `web/src/lib/schema.sql`. Tests: `bun test` (109). Full gate: `bash check.sh` (or `bun run check`).
- `site/`: static project website (`index.html`, `styles.css`, QR SVGs, Wrangler config).
- `.github/workflows/ci.yml`: runs `web/check.sh` on pushes to `main` and pull requests.

## API

- `GET /api/jobs` (optional `?job_id=H01`): derives board state from the append-only event log.
- `POST /api/jobs`: creates a new haul request (`H07` to `H99`) for valid property, hauler, and PTAR entities.
- `POST /api/events`: appends `picked_up`, `arrival_ping`, `dropoff_gps`, or PIN-gated `plant_ack` events (idempotent on `job_id:event_type:client_nonce`).
- `POST /api/whatsapp/webhook`: Twilio HMAC-SHA1 verified webhook for `SOLICITAR/PEDIR`, `OK`, and `ESTADO/VER`.
- `POST /api/debug`: public demo helpers (`reset`, `mint_scenario`, `stale_inject`, `whatsapp_sim`) operating only on fictional sample rows.

## Developing

Apply `web/src/lib/schema.sql` to a Supabase/Postgres database, copy `web/.env.example` to `web/.dev.vars`, and fill in the server secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `TWILIO_AUTH_TOKEN`, `APP_PUBLIC_URL`, plus optional `TWILIO_TEMPLATE_SID`).

```sh
cd web
bun install
bun run dev        # builds UI + CSS and serves Worker + assets via wrangler dev
bun run dev:ui     # Vite frontend dev server only
bash check.sh      # typecheck, tests, CSS/UI builds, Worker + site wrangler dry-runs
```

Deploy to Cloudflare Workers from `web/`:

```sh
bun run deploy       # app + API worker (cleanhaul.tech)
bun run deploy:site  # static project site (www.cleanhaul.tech)
```

Timezone: America/Costa_Rica. Currency: CRC. Locale: es-CR.

## Credits

Dependencies: Hono, Preact, Tailwind CSS, Cloudflare Workers, Supabase, Twilio (WhatsApp sandbox). All data on the live board is fictional demo data.

## Contributors, licence, final version

- Contributors: Danysh S (solo build: product design, code, testing, and pitch).
- Resources: built with access to resources from the SPUR Innovation Center.
- AI usage disclosure: an AI coding assistant (Claude Code, Anthropic) assisted with parts of the code and site copy; every line was reviewed, tested, and accepted by the contributor.
- Licence: MIT (see `LICENSE`).
- Final version: 29 Nov 2026, 09:14 CST (UTC-6, America/Costa_Rica).
