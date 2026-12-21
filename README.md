# Nihongo Dojo

A local Japanese learning site. Progress is stored in a SQLite file on your computer, so it survives shutdowns.

## Run
Requires Node.js 22 or newer. There is nothing to install.

    npm start        # then open http://localhost:4173
    npm test         # power-cut persistence test (SIGKILL, restart, export/import)

## Where your progress lives
- `data/nihongo.db` (WAL mode, synchronous=FULL). Every answer is committed immediately.
- `data/backups/`: automatic daily backup on start and every 24h (newest 14 plus one per month).
- Settings -> Export / Import JSON. Import makes a `pre-import` backup first.

## Auto-start on login
- Windows: Task Scheduler -> "At log on" -> `node server.mjs` in this folder.
- macOS: a launchd LaunchAgent running `node server.mjs`.
- Linux: a systemd user service (`systemctl --user enable --now nihongo-dojo`).

## Notes
- Binds to 127.0.0.1. `HOST=0.0.0.0` exposes it to your LAN with no login, so only do that on a network you trust.
- Audio uses your browser's Japanese voice (speechSynthesis). If none is installed the app tells you.
- Kana readings are standard hiragana (gojūon). Lesson content is original, no third-party data bundled yet.
