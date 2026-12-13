# Kadam Group of Textiles

The React frontend uses Supabase Auth, PostgreSQL, private Storage, Realtime and Edge Functions. The original FastAPI project is retained for archival verification and SQLite export. Do not run the old writer alongside the shared workspace.

## Run locally

Use Node 22. From frontend run `npm ci --legacy-peer-deps`, copy .env.example to .env.local and set the project URL and publishable key. Run `npm run dev`. Verify with `npm test` and `npm run build`. Render can deploy the repository as a static site using render.yaml. All browser configuration is public. Never put Brevo or service credentials in Vite settings.

## Operations

Sign in with a provisioned email and password. Administrators can add or deactivate employees, update issuer details, change numbering and notification recipient, and review delivery logs. Employees create Material or Weft outward entries, issue a gate pass and receive Return items under Material Inward. Corrections, deletion, restore and cancellation require an administrator. Editing the register retains issued snapshots and the original return balances.

Production access requires an active employee account. Use Forgot password to receive a one-time Brevo link. Confirm the factory address and telephone in Settings before issuing passes. Each inward transaction downloads a PDF and queues the same private receipt as an email attachment. Re-download from receipt history. For each receipt enter just the amounts currently received, independently for Nos., Meter and Weight. Unmeasured items need physical receipt confirmation. Overdue takes priority over partial status at 15 calendar days. Each employee has a separate read state.

The daily job runs at 09:00 IST and checks all open passes at least 15 days old. The email worker runs every five minutes. Pending combined outward emails wait 15 minutes for gate pass preparation. After that window separate messages may be sent. Sent means Brevo accepted a message. Check delivery in Brevo before retrying any uncertain attempt.

## Provisioning and transfer

Apply supabase/migrations in filename order on a fresh project. Update the account-recovery return URL for the hosted application. Replace the project URL in the scheduling migration and Render settings, and update the recipient in Settings. Disable public signup in hosted Auth, create a confirmed user and insert its UUID, employee name and admin role into profiles. Deploy account-recovery, gate-pass, email-worker and manage-employees with their shared modules and config.toml. Each verifies the caller internally. Set BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME and ADMIN_NOTIFICATION_EMAIL in Edge secrets. Verify the sender in Brevo. Use separate credentials for a company deployment.

For a company-owned project freeze writes, back up the database and private bucket separately, migrate identities with stable IDs or remap foreign keys, restore business data, and copy each private object with checksum verification. Recreate project-specific secrets and schedules. Reconcile unsent jobs and disable the old scheduler before enabling the new one. Validate RLS and counts before switching browser configuration. Keep the old project read-only until accepted. Free project suspension can interrupt scheduled work. Run the overdue check after resumption.

## Legacy data and checks

Keep a consistent SQLite backup made with the SQLite backup API. With backend dependencies installed, run `python -X utf8 supabase/scripts/export_legacy.py BACKUP ADMIN_UUID data/migration-export`. Review import.sql and execute only on an empty business schema. Legacy quantities are stored in thousandths. Verify every row against verification.json, upload legacy PDFs to the private gate-passes bucket at their recorded paths, compare SHA-256 and mark pdf_ready. Do not commit exports. The browser JSON export is supplementary and excludes Auth accounts and PDF files.

Run supabase/tests/workflow.sql in a test project. Fixtures roll back. For concurrent acceptance, open three independent profiles, submit outward entries simultaneously and check unique GP numbers. Try receiving the same final balance in two sessions. Only one may succeed. Verify a read notification remains unread in another account. Inspect delivery logs and the inbox for each event, including a multi-page PDF. Never use live company data for these checks.
