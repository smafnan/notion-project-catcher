# 🚀 Notion Project Catcher

> Share any link and it becomes a **classified row in your Notion project dashboard** —
> Lead vs Project, category, priority, status, notes, next action — using plain keyword
> rules. **No AI, no LLM.** One serverless function, free on Netlify.

![UI](ui.svg)

## Why
When you find a client website worth pitching or a repo/tool worth building with, you
don't want to stop and fill out a form. Share the link once; this turns it into a
structured, de-duplicated row you can triage later.

## How it works
1. **Fetch** — the function downloads the page (best-effort, ~6.5s budget).
2. **Classify** with deterministic rules (all editable at the top of `add.mts`):
   - `github.com`, `gitlab.com`, `huggingface.co`, `*.netlify.app`, `*.vercel.app` … → **Project** (repo link stored in a GitHub field)
   - business-site keywords in the page (Impressum, Öffnungszeiten, Termin, Zahnarzt, Restaurant, Friseur, Anwalt …) → **Lead**, category **Web Dev**
   - AI keywords (LLM, machine learning, chatbot …) → category **AI**
   - otherwise sensible defaults
3. **De-dupe** — matches the *specific* profile/repo (`instagram.com/<handle>`,
   `github.com/<owner>/<repo>`), not just the domain, so different profiles don't collide.
   Also checks the GitHub column so a repo can't be added twice.
4. **Write** the row to Notion via the API (data-source aware, `Notion-Version: 2025-09-03`).

## Endpoint
```
POST /add   body: { "key": "<CATCHER_KEY>", "url": "<link>" }
GET  /add?key=<CATCHER_KEY>&url=<link>
```
Opening `/add?key=…` in a browser shows the paste box above. Returns `{ ok, message }` for POST.

## Deploy it yourself
1. Create a Notion internal integration, copy its token, and share your dashboard page with it.
2. Import this repo as a Netlify site.
3. Set environment variables (never in code):
   | Variable | Value |
   |---|---|
   | `NOTION_TOKEN` | your Notion integration token |
   | `CATCHER_KEY`  | any random string — your private access key |
4. Put your database's data-source id in `add.mts` (`DS_ID`).

## Use from your phone
Make an iOS Shortcut (or Android "HTTP Shortcuts") that POSTs `{key,url}` to `/add`, enable
"Show in Share Sheet", and share any link to it.

## Security
No secrets live in this repo — the Notion token and access key are read from environment
variables at runtime (`Netlify.env.get`). Database IDs are not sensitive on their own.

## One-click bookmarklet (with a comment)
Prefer a button over the paste box? Make a bookmark that fires the current tab's URL at this
endpoint. Add `&pop=1` for a tidy self-closing confirmation popup, and `&note=<text>` to
attach your own comment — it's saved to the row's **Notes** field:

```
GET /add?key=<CATCHER_KEY>&url=<link>&note=<your comment>&pop=1
```

The bundled bookmarklet opens a small window showing what it caught plus a comment box:
**Enter** saves with your comment, **Esc** saves without. Your iPhone POST shortcut is
unaffected (it uses the JSON response).

MIT © Afnan
