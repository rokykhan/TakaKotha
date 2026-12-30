# TakaKotha: plan for the remaining work

Six items are left after the 15 smart tools. "Size" compares them with each other; it is not a time estimate.

| Order | Item | Size | Waiting on you |
|---|---|---|---|
| 0 | Try and commit the 15 tools | Small | A trial on your phone |
| 1 | Offline entry | Large | Nothing |
| 2 | Production launch | Medium | Server and domain |
| 3 | Error monitoring | Small | Sentry account |
| 4 | Family spending limit | Medium | Two decisions |
| 5 | Language switching | Large | Nothing |
| 6 | Receipt photo reading | Unknown until trial | Sample photos |

Production and monitoring come early if real users are waiting. If you have the server and domain now, do items 2 and 3 before item 1.

## 0. Before anything new

- Open `/tools` and try each tool, including "ছবি করে পাঠান" and "মনে করান" on a phone.
- Fix what is wrong, then commit, so later work starts from a saved base.

**Done when:** the tools are committed and CI passes.

## 1. Offline entry

**Today:** there is a web manifest but no service worker, so the app does not open without internet. Saving a transaction already accepts an `Idempotency-Key`, which stops the same entry being saved twice.

**First version:** add income and expense while offline. Editing, deleting, dues and transfers stay online only.

1. Add a service worker (`vite-plugin-pwa`) that caches the app's own files. Do not cache API responses.
2. Keep the signed-in user, account, wallets and categories on the device, so the entry form works offline.
3. When there is no connection, put the entry in a queue (IndexedDB) with its own idempotency key and the date it was made.
4. Send the queue in order when the connection returns or the app is opened.
5. Show "৩টি হিসাব পাঠানো বাকি". A refused entry stays in the list with the reason, to fix or delete.
6. Handle sign-out, account switching, an expired session and PIN lock. One user's queue must never be sent as another's.

**Risks:** lost or duplicated money entries. Check how long the server keeps idempotency keys before relying on them for late syncs. Balances shown offline are stale and must be labelled.

**Done when:** entries made in airplane mode appear exactly once after reconnecting, including when the connection drops during sending.

## 2. Production launch

**Today:** `docker-compose.prod.yml` has app, database, queue, scheduler, migration and backup services. It has never been built or run.

**Needed from you:** a server, a domain pointing to it, and email (SMTP) details for password reset. An SMS provider is optional.

1. Build the production images on your computer and fix what fails.
2. Set real values for the app key, database password, URL and mail on the server. Keep them out of git.
3. Work through `ISSUE-REPORT.md` items 1 to 5 (secrets in the image, HTTPS certificate, migrations, mail, backups). Check which are already fixed.
4. Start it, issue the HTTPS certificate and set up renewal.
5. Copy backups off the server, and restore one into an empty database to prove it works.

**Done when:** sign-up, password reset, PDF report and a restore all work on the real domain.

## 3. Error monitoring

**Today:** not installed.

**Needed from you:** a Sentry account with one project for the backend and one for the frontend.

1. Add `sentry/sentry-laravel` and `@sentry/react`, switched on only when a DSN is set.
2. Strip amounts, names, phone numbers, notes, share-link tokens and request bodies before anything is sent.
3. Trigger a test error on each side.

**Done when:** both test errors show up in Sentry with no personal data in them.

## 4. Family spending limit

**Today:** roles are owner, admin, editor and viewer, and each can see the whole ledger. Transactions record who created them.

**Decide first:**
- Over the limit: only warn (recommended), or block?
- Should a limited member see only their own entries (recommended)?

1. Add a "member" role that can add expenses and read only their own.
2. Store a monthly limit per member, set by the owner or an admin.
3. Restrict every read route for this role: dashboard, reports, wallets, dues, search, tools and downloads.
4. Show the member what is left. Notify the owner when the limit is passed.

**Risk:** one unrestricted route shows the whole family's money. The role should be refused by default and allowed route by route.

**Done when:** tests confirm a member gets no one else's data from any route.

## 5. Language switching

**Today:** Bangla and English files exist, but much of the interface has Bangla written directly in the code, across the pages, pop-ups and tools.

1. Move text into `locales/bn.json` and `locales/en.json`, one screen at a time: dashboard, dues, wallets, settings, then the rest.
2. Use the chosen language for dates, numbers and month names.
3. Translate server messages, emails and PDFs.
4. Add a test that fails when a key exists in only one language file.

Bangla stays the default. The bKash/Nagad parser and voice entry keep understanding Bangla whatever the language.

**Done when:** every screen reads correctly in both languages.

## 6. Receipt photo reading

**Needed from you:** about 20 photos of real receipts, printed and handwritten, with other people's names and numbers covered.

1. Trial first, no app changes. Compare free on-device or server OCR (Tesseract with Bangla) with a paid AI vision service.
2. Measure how often the total and date come out right.
3. Decide whether to build it. A paid service also means receipts leave your server, so users must be told.
4. If yes: after a photo is chosen, pre-fill amount and date. The user always checks before saving.

**Done when:** the trial results are written down and you have decided.

## For every item

- Add tests, and run the backend and frontend suites.
- Try it in the running app before starting the next one.
- Keep new interface text in Bangla.
