# Daily Adin admin

## Phase 1 local run

Use Node.js 24 and start the existing MariaDB instance on 127.0.0.1:3306. The local .env is already configured. On a new machine copy .env.example to .env, set database credentials and generate a unique SESSION_SECRET with at least 32 random bytes. Keep the .env private.

From dailyadinnode in PowerShell run

    npm.cmd ci
    npm.cmd run build
    npm.cmd start

Visit http://127.0.0.1:4100/admin with an active Laravel account. During development npm.cmd run dev runs the TypeScript watcher. Stop the other Node process on this port before starting the watcher.

The application reads DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME and DB_PASSWORD. This workstation uses adin_bongo_db. APP_TIMEZONE controls the day boundary for counts. UPLOAD_ROOT points to the shared Laravel public/uploads directory. The dashboard uses copied assets from public/adminAssets. Sessions are stored under .local/sessions with a dedicated cookie and SESSION_LIFETIME in minutes. NODE_ENV=production enables secure cookies and checks the APP_URL hostname. PORT controls the loopback listener.

## Phase 1 checks

- Confirm guest redirects, validation, valid login, dropdown, sidebar and sign out. Check the role-specific Tag, Writer and Admin Area menus. Other modules are scheduled for subsequent phases.
- Compare the 12 dashboard tiles after the 30-second count cache expires. The total counts exclude soft-deleted records on models using SoftDeletes.
- Local Chrome comparisons at 1366 x 850 and 390 x 844 matched the Laravel login and dashboard in full-page screenshots. The test used a disposable account with a PHP bcrypt hash. The fixture was removed after verification.

## Production process for the current phase

Install dependencies and build as above. Set NODE_ENV=production, APP_URL to the public HTTPS admin origin and PORT to the private upstream port. Set the shared upload path and allow the service user to write the private .local directory. Run one PM2 process from the project directory with pm2 start dist/server.js --name dailyadin-admin and persist it using pm2 save. The login counters are in memory per process. Configure the local reverse proxy to terminate TLS and forward the original Host, overwrite X-Forwarded-Proto with the incoming scheme and X-Forwarded-For with the client IP, then proxy to 127.0.0.1:4100. Keep the main Laravel site serving the remaining routes during verification.
## Phase 2 verification

The same start command now serves the editorial pages on /dashboard. Use the Bangla, Scroll News and Configuration sidebar groups. Category management and Menu Management require role 1. Publishing requires role 1, 2 or 6. The team, writer, tag management and report screens are scheduled for Phase 3.

- Test the category filters, article editor, CKEditor image upload, tags, lock cancellation, preview links, status toggle and history. The news DELETE action mirrors the empty Laravel action. It leaves the article in place.
- Check category and subcategory lists, special categories, location filters, menu JSON and both scroll types. Division and district creation and all three location deletions return 403.
- FRONTEND_URL controls article links. CACHE_PREFIX must match Laravel's database cache prefix. Configure NEWS_REVALIDATION_URL and NEWS_REVALIDATION_SECRET together to enable frontend notifications. The local environment has no notification endpoint.
- Write tests used MariaDB temporary tables and an isolated upload folder. The running app uses the shared database and shared uploads. Edits from the running app persist.
