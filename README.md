# TakaKotha (টাকাকথা) — Docker + Laravel 12 + React 19

Bangla-first personal and small-business income/expense ledger built with **Docker, PHP 8.3, Laravel 12, PostgreSQL 16, Redis 7, Gotenberg (Bangla-safe Chromium PDF), and React 19 + TypeScript + Tailwind CSS v4**.

## Quick Start

```powershell
# 1. Start Docker stack (uses ports 8088, 5438, 6388, 8028 to avoid conflicts)
docker compose up -d

# 2. Run migrations & seed demo data
docker compose exec app php artisan migrate --seed

# 3. Open the app
# Web App:  http://localhost:8088
# OpenAPI:  http://localhost:8088/docs/api
# Mailpit:  http://localhost:8028
```

## Demo Credentials (after seeding)

- Email: `demo@aybay.local`
- Password: `password123`

## Useful Commands

```powershell
# Run backend tests
docker compose exec app php artisan test

# Run frontend tests & typecheck
docker compose exec frontend npm test
docker compose exec frontend npm run typecheck

# Build production frontend bundle
docker compose exec frontend npm run build
```

## Safe Dev Defaults

- **SMS (`SMS_DRIVER=log`)**: Due reminder SMS messages are written to `sms_logs` and Laravel logs without sending real SMS.
- **Email (`MAIL_HOST=mailpit`)**: Captured locally in Mailpit (`http://localhost:8028`).
- **Billing**: Plans and subscriptions use MVP mock status without live payment charging.
