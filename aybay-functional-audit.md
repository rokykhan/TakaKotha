# AyBay deployed app — functional audit (frontend/backend)

**Target:** https://aybay.qomarix.com/  
**Method:** Read-only review in the existing Chrome session, 26 Dec 2026.  
**Status:** Frontend pages and visible controls reviewed; mutation and backend behavior not yet end-to-end tested.

## Summary

The deployed frontend exposes a Bengali income/expense app with transaction and receivable/payable sections, budgets, savings, tasks, multiple accounts, PDF reports, notes, wallets, PIN protection, invoice/report customization, family, premium, and account settings. I could verify that the UI loads and renders empty states and controls. I could not verify successful create/update/delete, PDF generation, SMS delivery, or API/database persistence because those operations submit or change data.

No backend source, API documentation, deployment logs, database access, or network request trace is available in this workspace. A rendered page or button is not evidence that its backend endpoint succeeds. This report keeps those items unverified instead of guessing.

## Functional map

| Area | What the UI shows | Frontend status | Backend status |
|---|---|---|---|
| Home/dashboard | Period/month selection, income/expense/balance summaries, search/filter, add income/expense actions | Page loaded; empty-account state visible | Not verified |
| Receivables/payables (`/dues`) | Receivable/payable/total tabs, refresh, new record, SMS reminder action | Page loaded; empty list visible | Not verified |
| Budgets (`/budget`) | Month selection, budget list and add budget action | Page loaded; empty state visible | Not verified |
| Savings (`/savings`) | Savings categories and add-category action | Page loaded; empty state visible | Not verified |
| Tasks (`/tasks`) | Search, ongoing/completed tabs, new task | Page loaded; empty ongoing state visible | Not verified |
| Multi-account (`/profile`) | Account list and add account action | Page loaded; account list visible | Not verified |
| PDF report (`/report`) | Income/expense/both selectors; daily, monthly, yearly, custom download; category report | Controls and empty category state visible; no PDF downloaded | Not verified |
| Notes (`/notes`) | List mode, more options, add note | Page loaded; empty state visible | Not verified |
| Wallets (`/wallets`) | Total balance, transfer, history, add wallet; history route is `/wallets/history` | Page loaded; empty state visible; transfer not run | Not verified |
| PIN (`/pin`) | Enable/disable PIN protection, 4-digit keypad and delete control | UI read only; no PIN entered or setting changed | Not verified |
| Report customization (`/report/settings`) | Invoice settings, logo/signature upload, company fields, currency symbol, entry ordering, live preview, save | Form and sample preview visible; no changes saved | Not verified |
| Family (`/family`) | Family plan status | Page loaded; no-plan state visible | Not verified |
| Settings (`/settings`) | Account settings, language, more settings, activity, support/chat, community and app links, referral, social links | Main settings page loaded; linked destinations not all reviewed | Not verified |
| Account settings (`/settings/account`) | Login/security link, custom currency, auto-category, theme, font, timezone, multi-currency, last-month balance handling, SMS controls/template, delete-account action | Options visible; no switches changed and no destructive action used | Not verified |
| Login/security (`/security`) | Login methods, add/remove links, password, optional 2-step verification | Page loaded and read; no credential/security action taken | Not verified |
| Premium, notifications, stars, wallet history, language, SMS template, more settings, activity | Routes/links visible in navigation/settings | Not all destination pages reviewed | Not verified |

## Observed frontend behavior

- Page navigation updates the browser path and the shared app shell remains visible on internal sections.
- Several data-driven pages show a specific empty state with a create action when no records exist.
- Tasks expose separate ongoing and completed views plus search.
- Reports expose multiple periods and type filters; their download actions were not triggered.
- Wallets expose transfer and history; transfer was not triggered.
- Report customization has editable fields and a sample live preview. The preview content is sample data and was not treated as account data.
- PIN and security pages expose settings that could affect login/security; they were only read.
- Account settings include controls for category suggestions, currency, timezone, carryover, SMS, and account deletion. No controls were changed.

## Backend verification boundary

To verify frontend-to-backend behavior, the following evidence is still needed:

1. A staging/test account or explicit approval to create test records in the current account.
2. A safe test plan covering create, read, update, and delete for each supported entity, plus expected cleanup behavior.
3. Backend/API access (OpenAPI docs, source repository, staging URL, or server logs). The browser UI alone cannot establish API status codes, validation rules, authorization checks, persistence, or database side effects.
4. For SMS, payment/premium, external linking, and account/security flows, test destinations and permitted scope. These can send data or change access, so they must not be exercised as generic smoke tests.

## Defect and usability notes

- Several sections were empty in the inspected account, so populated-list and pagination behavior could not be checked.
- The task route initially exposed only its search field while loading; after settling, ongoing/completed controls and empty state were visible.
- No reliability conclusion can be made about backend latency, error handling, persistence, or concurrent updates from these page reads.

## Next test pass

After test-data scope is confirmed, test one identifiable dummy item per CRUD module in staging, record the UI result and corresponding API request/response, verify the record after reload, then follow the approved cleanup plan. Keep SMS, account deletion, authentication changes, premium purchases, and financial transfers out of the pass unless separately and specifically approved.
