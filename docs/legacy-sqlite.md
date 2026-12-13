# Kadam Group of Textiles — Outward Management

Single-user Material / Weft Outward registers, searchable history and reference-based customer-copy Gate Pass PDFs. React + TypeScript + Vite frontend; FastAPI + SQLAlchemy + Alembic + SQLite backend; ReportLab PDFs.

## Local setup (Windows PowerShell)

Requires Python 3.10+ and Node 22. The deployment image uses Python 3.12.

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend/requirements.txt
Copy-Item .env.example .env
cd frontend
npm.cmd ci --legacy-peer-deps
npm.cmd run build
cd ..
.\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --workers 1
```

Open http://127.0.0.1:8000. On a fresh database, create the single administrator account (password at least 12 characters). Remote and production setup requires `SETUP_TOKEN`. There is no registration after setup and no hardcoded production credential.

For frontend development, run `npm.cmd run dev` inside `frontend` in a second terminal; Vite proxies `/api` to the Python server. Set the allowed development origins in `.env`. Linux/macOS use `.venv/bin/python` and `npm`.

The database defaults to `data/kadam.sqlite3`. The app creates it with Alembic migrations and starts automatic backups. Keep `.env`, data and backups out of Git. To use real data locally, set `DISPOSABLE_DEMO=false` and confirm issuer details in Settings. The confirmed issuer name is Kadam Group of Textiles; the address and telephone still require client input.

## Employee workflow

1. Open Material Outward or Weft Outward and choose New Entry.
2. Enter date, party, Through and one or more items. Five rows are shown initially; unused rows are skipped. Numbers accept up to three decimal places.
3. Save, or choose Save & Generate Gate Pass. A unique number is assigned on save.
4. Review item quantities, Return / Non-Return and remarks. Preview the actual PDF, then generate it.
5. Download or open the saved PDF to print at 100% / A4 portrait. Re-download it from Gate Pass History.

Records support date/type filtering, party/number search, edits, recoverable soft deletion and CSV export. Issued gate passes retain a snapshot; later record edits never silently alter them. The register detail also has a printable register layout with blank signature lines.

Settings contains company identity, shared/separate numbering, 12/24-month retention review, password change, full backup/restore and (demo only) fictional sample data. Restoration replaces the database and administrator credentials, creates a recovery backup and signs out every session. Log in using the credentials stored in the restored backup.

## Free Render demo — explicitly disposable

The owner chose the free plan for client review. `render.yaml` intentionally has no disk. **Records, accounts and server backups may disappear after a restart or deployment. Use fictional data only.** Download any backup you want to retain. This does not meet production data-retention requirements.

1. Push this repository to GitHub.
2. In Render, choose New → Blueprint and select `NightCrawler909/kadam_textiles`, or create a Docker Web Service from that repository. Select the **Free** instance.
3. Use `render.yaml` environment variables. Set `ALLOWED_ORIGINS` to the exact assigned `https://…onrender.com` origin (no trailing slash). Render generates `SETUP_TOKEN`; keep it private and retrieve it from the service's Environment page for initial setup.
4. Deploy. The Docker build compiles React, installs Python requirements and starts one FastAPI worker. `/api/health` must return `{"status":"ok"}`.
5. Open the assigned HTTPS URL, use the setup token to create the administrator, and choose Settings → Add fictional sample records. Do not publish the password or setup token in GitHub.
6. Verify login, both register types, PDF download and backup download from the hosted URL before sharing it with the client.

If creating a service manually, set `ENVIRONMENT=production`, `DISPOSABLE_DEMO=true`, `DATA_DIR=/app/data`, a random secret `SETUP_TOKEN` and the exact `ALLOWED_ORIGINS`. Port is supplied by Render. Automatic disk migrations run at process startup, not at Docker build time.

For real records, use `docs/render-persistent.yaml`: a paid instance, mounted disk at `/var/data`, `DATA_DIR=/var/data` and `DISPOSABLE_DEMO=false`. Confirm filesystem ownership for the non-root app user, restore the desired database, and verify persistence across a redeploy. Keep off-site downloaded backups. See [Render persistent disk documentation](https://render.com/docs/disks).

## Checks

```powershell
.\.venv\Scripts\python -m pytest backend/tests -q
cd frontend
npm.cmd test
npm.cmd run build
npm.cmd audit
```

Backend tests cover setup/login/logout, authorization/CSRF/throttling, both register types, decimal validation, concurrent numbering, filtering, edits, deletion/restoration, PDF fields and pagination, immutable PDFs, backups/restore, reopened database persistence and settings. Frontend tests cover validation, setup, multi-row Weft entry, preservation after save failure and gate-pass review mapping. CI runs both suites and the production build.

Visual PDF review uses Poppler: `pdftoppm -png -scale-to 1300 -singlefile sample.pdf preview`. The original photo does not establish exact paper dimensions; A4 portrait and final issuer details require a client paper-print review.

## Further documentation

- [Reference analysis and unresolved business details](docs/reference-analysis.md)
- [Architecture, security and operating limits](docs/architecture.md)
- [Future Windows packaging](docs/desktop-packaging.md)

The Windows installer is intentionally outside this phase.
