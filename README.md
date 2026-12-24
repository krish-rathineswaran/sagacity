# Sagacity

Sagacity is a research workspace. You ask a research question. Sagacity finds
real papers from academic indexes, extracts claims with evidence, compares
papers, maps relationships, and builds a traceable literature review. Feedback
you give changes the next search plan.

## Features

- **Discover** real papers from OpenAlex, Semantic Scholar, Crossref, and
  arXiv. Save or reject each paper. Rejected papers teach the plan.
- **Analyze** a paper. Get structured claims, methods, findings, limitations,
  and page-level evidence. PDF text extraction runs locally with PyMuPDF.
- **Synthesize** across saved papers. Compare methods and findings. See
  agreements, disagreements, and research gaps.
- **Review** with an editable outline, citations in APA, MLA, Chicago, or
  Harvard style, and checked citation metadata.
- **Feedback** such as "more recent work" or "exclude this topic" updates the
  search plan and ranking. Every change is shown and can be undone.
- **Graph** view of papers, claims, and relationships.
- Accounts with hashed passwords, HTTP-only session cookies, and per-user data
  isolation.

## Stack

- Next.js 16 (App Router), React 19, TypeScript
- Postgres (Supabase) with Row-Level Security; local PGlite database for
  development
- Server-side AI providers (Groq by default; Kilo, OpenRouter, Pollinations,
  or Adaption Labs can be configured with environment variables)
- Python 3 and PyMuPDF for PDF text extraction

## Run locally

Requirements: Node.js 20 or later, npm, and Python 3 (optional, for PDF text
extraction).

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

With no `DATABASE_URL`, the app creates a local Postgres-compatible database
at `.data/pgdata` and applies migrations on first use. For a hosted database,
set `DATABASE_URL` in `.env.local`. See `.env.example` for all variables.

Add at least one AI provider key (for example `GROQ_API_KEY`) in `.env.local`.
Keys stay on the server and never reach the browser. Without a key, AI steps
show a clear "unavailable" state.

Optional PDF extraction setup:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

## Environment variables

All variables are server-side. See [.env.example](.env.example) for details.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (Supabase). Unset uses local PGlite. |
| `PGLITE_DATA_DIR` | Local database folder. Default `.data/pgdata`. |
| `COOKIE_SECURE` | Force `Secure` cookies when the host does not send `X-Forwarded-Proto`. |
| `APP_URL` | Public URL of the app. |
| `AI_DAILY_USE_LIMIT` | Daily AI use cap per user. Default 30. |
| `GROQ_API_KEY`, `GROQ_MODEL` | Primary research engine. |
| `ADAPTION_API_KEY`, `ADAPTION_MODEL` | Adaptive intelligence engine. |
| `OPENALEX_EMAIL`, `OPENALEX_API_KEY` | OpenAlex polite pool or key. |
| `SEMANTIC_SCHOLAR_API_KEY` | Higher limits for Semantic Scholar. |
| `PDF_PYTHON` | Python path with PyMuPDF installed. |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on port 3000. |
| `npm run build` | Production build. |
| `npm start` | Start the production server. |
| `npm run typecheck` | Run TypeScript checks. |
| `npm run db:migrate` | Apply SQL migrations to the configured database. |
| `npm run qa` | Two-user HTTP checks: sign-up, login, ownership, logout. |
| `npm run test:adaptive` | Adaptive intelligence checks. |
| `npm run test:dual-ai` | AI provider checks. |

## Security

Read [SECURITY.md](SECURITY.md) for how to report a vulnerability and how the
app protects data. In short: server-only keys, ownership checks on every
route, Row-Level Security on all tables, nonce-based CSP, HSTS, CSRF origin
checks, rate limits, and a daily AI use cap.

Do not commit `.env.local`, `.data/`, or database dumps.

## Legal

- [Terms of Service](TERMS.md) (also at `/terms` in the app)
- [Privacy Policy](PRIVACY.md) (also at `/privacy` in the app)

## License

[MIT](LICENSE)
