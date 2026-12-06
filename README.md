# Clean Haul (Saneamiento Verificado)

Two-party chain-of-custody records for septic hauling in Tamarindo, Costa Rica (SDG 6.3, wastewater safely treated). A haul is marked **Verified** only after the treatment plant (PTAR) independently confirms the received volume.

## Live

- **App (phone-first PWA):** https://cleanhaul.tech (public board, driver, plant, and property views; WhatsApp commands `SOLICITAR/PEDIR, OK, ESTADO/VER`). Fallback: https://clean-haul.danysh-3197.workers.dev
- **Project website (bilingual ES/EN):** https://www.cleanhaul.tech (project background, sourced evidence table, test logs, data dictionary, commercial hypotheses with refutation criteria, and safety boundaries). Fallback: https://clean-haul-site.danysh-3197.workers.dev

## How it works

- Board state is derived at read time from an append-only event log in Supabase/Postgres.
- Drivers report hauls by WhatsApp text without installing an app or logging in. The plant closes each haul with a gate PIN; volume mismatches over 15% and drop-offs outside the 500 m PTAR geofence flag the record as disputed.
- Missing values stay `Unknown`, and duplicate submissions preserve the original event.
- `POST /api/debug` is intentionally public for live demos: it touches only fictional sample rows and contains no secrets or personal data.

## Repo layout

- `web/`: Hono worker (API + Twilio webhook) with a Preact/Vite/Tailwind frontend. Tests: `bun test` (86). Full gate: `bash check.sh`.
- `site/`: static project website.

## Developing

    cd web
    bun install
    bun run dev
    bash check.sh

Timezone: America/Costa_Rica. Currency: CRC. Locale: es-CR.

## Credits

Dependencies: Hono, Preact, Tailwind CSS, Cloudflare Workers, Supabase, Twilio (WhatsApp sandbox). All data on the live board is fictional demo data.

## Contributors, licence, final version

- Contributors: Danysh S (solo build: product design, code, testing, and pitch).
- Resources: built with access to resources from the SPUR Innovation Center.
- AI usage disclosure: an AI coding assistant (Claude Code, Anthropic) assisted with parts of the code and site copy; every line was reviewed, tested, and accepted by the contributor.
- Licence: MIT (see `LICENSE`).
- Final version: 29 Nov 2026, 09:14 CST (UTC-6, America/Costa_Rica).
