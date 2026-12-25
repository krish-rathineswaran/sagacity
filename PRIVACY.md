# Sagacity Privacy Policy

Last updated: December 25, 2026

This policy is the same as the in-app page at `/privacy`.

## 1. What we collect

**Account data:** your name, email address, a hash of your password (scrypt),
and a hash of your session token.

**AI settings:** if you save your own provider in Settings, we store your
provider choice, model, base URL, and API key on our server. The key is never
sent back to the browser.

**Your research content:** projects, research questions, saved and rejected
papers, extracted claims and analyses, feedback, search plans, notes,
syntheses, review outlines and drafts, and preferences.

**Paper documents:** PDF text that Sagacity extracts and stores so you can
cite pages and sections.

**Technical data:** server logs record basic request data such as time, route,
status code, and a shortened address, to run the service and block abuse. We do
not log passwords, session tokens, or API keys.

## 2. How we use it

- To run your account and keep you signed in.
- To search, analyze, compare, and draft with your research content.
- To change the search plan when you give feedback.
- To apply rate limits and the daily AI use cap.
- To find and fix errors and keep the service secure.

We do not sell your data. We do not use your content for ads.

## 3. Who receives data

We share only what a task needs:

- **Academic indexes** (OpenAlex, Semantic Scholar, Crossref, arXiv) receive
  your search queries and paper identifiers.
- **AI providers** receive the research question, project brief, paper titles,
  abstracts or extracted text, and feedback needed for the step you started.
  Cloudflare Workers AI is the main research engine, and Groq is used as an
  automatic fallback when Cloudflare is unavailable, rate-limited, or out of
  quota. Adaption Labs handles feedback adaptation, and Kilo, OpenRouter,
  Pollinations, or a custom OpenAI-compatible endpoint may be used when
  configured. API keys stay on our server.
- **Database host** (Supabase, when `DATABASE_URL` is set) stores your data.
- **Hosting provider** runs the server.

We can also share data if the law requires it or to protect the service and
its users.

## 4. Cookies and browser storage

Sagacity sets one cookie, `sagacity_session`, to keep you signed in. It is
`HttpOnly` and `SameSite=Lax`, and it is also `Secure` and partitioned over
HTTPS. We do not use analytics, advertising cookies, or trackers. We do not
store sign-in tokens in `localStorage`.

## 5. How long we keep data

We keep your account and research content until you ask us to delete your
account. Server logs are kept for a short time for security and error checks.
When you sign out, the session ends and its token stops working at once.

## 6. Your choices

You can:

- Ask for a copy of your data.
- Ask us to correct or delete your data or your account.
- Object to how we use your data.
- End use of the service at any time.

To make a request, contact us at
https://github.com/krish-rathineswaran/sagacity. We may need to confirm that
you own the account before we act.

## 7. Security

Passwords are hashed. Session tokens are stored as hashes. Keys stay on the
server. Row-Level Security keeps each account's data separate. Access to
private and local network addresses is blocked when the server fetches PDFs.
Read [SECURITY.md](SECURITY.md) for more.

## 8. Children

Sagacity is not for children under 16. We do not knowingly collect data from
children.

## 9. International use

Your data may be stored and processed in other countries where our providers
run. We use the safeguards our providers offer for these transfers.

## 10. Changes to this policy

We can update this policy. When we do, we change the date at the top of this
page. If a change is important, we will tell users in the app.

## 11. Contact

For privacy questions or requests, contact us at
https://github.com/krish-rathineswaran/sagacity.
