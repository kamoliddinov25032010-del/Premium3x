# AI | Coding Builder — Premium Giveaway

One-day giveaway platform: public registration, live winner wall, protected admin draw and CSV export.

## Deploy to Railway
1. Upload this project to a GitHub repository.
2. Create a Railway project and deploy from that repository.
3. In Railway Variables set:
   - `ADMIN_PASSWORD` — a strong private admin password
   - `SESSION_SECRET` — a long random string
   - `DATA_DIR` — `/data`
4. Add a Railway Volume and mount it at `/data`.
5. Deploy. Public site is `/`; admin is `/admin.html`.

No SQL or external database is required. Participants are stored in `participants.json` on the mounted volume.

## Admin
Open `/admin.html`, log in using `ADMIN_PASSWORD`.
Admin features: draw up to 3 distinct winners, registration toggle, participant search, winner history, Telegram profile links, CSV export.

## Notes
- Change the admin password and session secret before public launch.
- A volume is recommended for persistent data.
- This project does not send unsolicited Telegram messages. Users must start a Telegram bot first for bot messaging.
- The draw result is selected server-side using Node's cryptographic random selection; the wheel is visual animation only.
- The project is designed for a short event. Back up the participants file before the draw.
