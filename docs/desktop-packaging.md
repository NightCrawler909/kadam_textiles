# Future Windows packaging (not built in this phase)

Reuse `frontend/dist` and the existing FastAPI application. Package the Python backend with PyInstaller, including Alembic migration files, ReportLab dependencies, the bundled logo and the compiled frontend. Resolve resource paths from the PyInstaller bundle in the packaging bootstrap; keep data paths environment-configurable.

An Electron main process should choose a free loopback port, set `DATA_DIR` to `%LOCALAPPDATA%\KadamTextiles`, set `ENVIRONMENT=development` for local HTTP cookie transport, disable disposable demo mode, generate a setup token on first launch, and launch the backend with `--host 127.0.0.1 --workers 1`. Configure the one exact loopback origin. Wait for `/api/health` before loading the same-origin frontend in a BrowserWindow.

Use Electron context isolation and sandboxing, disable renderer Node integration, deny external navigations, validate IPC, and open external links only in the system browser. Treat the backend as a managed child process: capture logs, detect startup failures, stop it cleanly on application exit, and enforce a single running application instance. Pass secrets through process environment, not command-line arguments or renderer code.

The installer must never store the database beside executable files or delete `%LOCALAPPDATA%\KadamTextiles` during update/uninstall. Back up before each migration. Test reinstall, upgrade, rollback recovery, abrupt shutdown and two-launch behavior. Add a user-configurable PDF output folder with explicit filesystem permission handling through Electron; browser downloads remain available meanwhile.

No Electron application, PyInstaller executable or installer has been generated in this phase. Packaging acceptance requires offline login, full register workflows, PDF printing, backup/restore and update-persistence testing on a clean Windows machine.
