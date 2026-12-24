# Security Policy

## Report a vulnerability

Do not open a public issue for a security problem.

Use GitHub private vulnerability reporting on this repository:
https://github.com/krish-rathineswaran/sagacity/security/advisories/new

Include:

- What the problem is and where it is (route, file, or URL).
- Steps to reproduce it.
- What an attacker could do.
- Any proof of concept, log, or screenshot.

Please give us time to fix the problem before you tell others about it. We aim
to reply within 5 working days.

## Supported versions

Only the latest commit on `main` gets security fixes.

## Scope

In scope:

- The Next.js app in this repository (pages, API routes, proxy).
- Authentication, sessions, and access control between accounts.
- Database rules in `supabase/migrations/`.
- Server-side request handling (SSRF, input handling, rate limits).

Out of scope:

- Vulnerabilities in third-party AI providers or academic indexes.
- Findings that need a compromised device, browser extension, or stolen
  password.
- Reports from automated scanners with no proof of impact.

## How the app protects data

- Passwords are hashed with scrypt. Session tokens are stored as SHA-256
  hashes. The session cookie is `HttpOnly`, `Secure` on HTTPS, and `SameSite`.
- Every project, paper, note, and feedback route checks that the signed-in user
  owns the row. Logout deletes the session row.
- Row-Level Security is on for all tables. Grants are explicit. There is no
  `using (true)` policy and no `security definer` function.
- API keys stay on the server. `.env*` files are ignored by Git.
- Requests carry a nonce-based Content-Security-Policy, HSTS, nosniff,
  frame-ancestors and Referrer-Policy headers. Cross-site state-changing
  requests are rejected. Probes for `.env`, `.git`, source paths, and map
  files get a 404.
- Login, sign-up, and AI routes have rate limits. AI routes have a daily use
  cap per user. PDF fetching blocks private and loopback addresses.
- Never share real keys, `.env.local`, `.data/`, or database dumps in an issue,
  pull request, or screenshot.

## Secrets in this repository

The SQL files in `supabase/migrations/` contain schema, functions, triggers,
and idempotent backfill statements only. They contain no credentials, keys, or
seed users.
