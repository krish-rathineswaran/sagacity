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
- Server-side AI providers (Cloudflare Workers AI as the main research engine,
  with Groq as automatic fallback; Adaption Labs for feedback adaptation; Kilo,
  OpenRouter, Pollinations, or a custom OpenAI-compatible endpoint can be
  configured with environment variables)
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

Add your Cloudflare Workers AI keys (`CLOUDFLARE_ACCOUNT_ID` and
`CLOUDFLARE_API_TOKEN`) in `.env.local`. For the automatic fallback, add
`GROQ_API_KEY` too. Keys stay on the server and never reach the browser.
Without a key, AI steps show a clear "unavailable" state. On a hosted server
such as Railway, add the same variables in the service environment instead of a
file. The repo includes a `Dockerfile` and `railway.json` for Railway; the app
listens on Railway's `PORT` and answers health checks at `/api/health`.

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
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_MODEL` | Primary research engine (Cloudflare Workers AI). The default model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. |
| `GROQ_API_KEY`, `GROQ_MODEL` | Fallback research engine. Used when Cloudflare is unavailable, rate-limited, or out of quota. |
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

Do not commit `.env.local`, `.env`, `.data/`, or database dumps. `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` belong in `.env.local` for local use, and in the host's environment settings for production.

## Legal

- [Terms of Service](TERMS.md) (also at `/terms` in the app)
- [Privacy Policy](PRIVACY.md) (also at `/privacy` in the app)

## License

[MIT](LICENSE)
