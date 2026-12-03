# Clean Haul — Saneamiento Verificado

Two-party chain-of-custody records for septic hauling in Tamarindo, Costa Rica.
A haul only counts as **Verified** when the treatment plant (PTAR) independently
confirms the received volume — the hauler's word alone is never enough. Built for
SDG 6.3 (wastewater safely treated).

## Live

- **App (phone-first PWA):** https://cleanhaul.tech — public board,
  driver, plant and property views, WhatsApp command grammar (SOLICITAR / OK / ESTADO).
  (Fallback: https://clean-haul.danysh-3197.workers.dev)
- **Project website (bilingual ES/EN):** https://www.cleanhaul.tech —
  story, evidence table with sources, test logs, data dictionary, commercial hypotheses
  with refutation criteria, safety boundaries.
  (Fallback: https://clean-haul-site.danysh-3197.workers.dev)

## How it works

- Append-only event log (Supabase/Postgres); every board state is re-derived from
  events at read time, never stored.
- A driver's whole flow is a WhatsApp text — no app install, no login. The plant closes
  each haul with a gate PIN; volume mismatches beyond 15% and drop-offs outside the
  500 m geofence around the PTAR dispute the record.
- Unknown data is never coerced to zero, and duplicates never overwrite an original.
- `POST /api/debug` is open by design: it operates only on fictional sample rows for
  live demos and holds no secrets or personal data.

## Repo layout

- `web/` — the app: Hono worker (API + Twilio webhook) with a Preact/Vite/Tailwind
  frontend. Tests: `bun test` (58). Full gate: `bash check.sh`.
- `site/` — the static project website.

## Developing

    cd web
    bun install
    bun run dev
    bash check.sh

Timezone: America/Costa_Rica. Currency: CRC. Locale: es-CR.

## Credits

Dependencies: Hono, Preact, Tailwind CSS, Cloudflare Workers, Supabase,
Twilio (WhatsApp sandbox). All data on the live board is fictional sample data.

## Contributors, licence, final version

- Contributors: Danysh S — product design, code, testing and pitch (solo build).
- Resources: the SPUR Innovation Center kindly provided access to their resources for this project.
- AI usage disclosure: an AI coding assistant (Claude Code, Anthropic) supported
  development of parts of the code and site copy; every line was reviewed, tested
  and accepted by the contributor.
- Licence: MIT — see `LICENSE`.
- Final version: 29 Nov 2026, 09:14 CST (UTC-6, America/Costa_Rica).
