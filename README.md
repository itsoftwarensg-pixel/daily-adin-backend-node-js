# Daily Adin admin

## Start both apps on this Windows PC

After a reboot open PowerShell in dailyadinnode and run

    .\scripts\start-local.ps1

This starts the existing MariaDB 13.0 instance if port 3306 is free and leaves the database running after the apps stop. If MariaDB is already running you can use

    npm.cmd run local -- --verify

Open http://127.0.0.1:4100/admin and http://127.0.0.1:4125. Both apps share a temporary secret for the Next.js cache refresh. Verify expects HTTP 204. Stop with Ctrl+C. The apps use the real local database. Use the isolated test scripts for experimental edits.

## Local run through Phase 5

Use Node.js 24 and start the existing MariaDB instance on 127.0.0.1:3306. The local .env is already configured. On a new machine copy .env.example to .env, set database credentials and generate a unique SESSION_SECRET with at least 32 random bytes. Keep the .env private.

From dailyadinnode in PowerShell run

    npm.cmd ci
    npm.cmd run build
    npm.cmd start

Visit http://127.0.0.1:4100/admin with an active Laravel account. During development npm.cmd run dev runs the TypeScript watcher. Stop the other Node process on this port before starting the watcher.

The application reads DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME and DB_PASSWORD. This workstation uses adin_bongo_db. APP_TIMEZONE controls the day boundary for counts. UPLOAD_ROOT points to the shared Laravel public/uploads directory. The dashboard uses copied assets from public/adminAssets. Sessions are stored under .local/sessions with a dedicated cookie and SESSION_LIFETIME in minutes. NODE_ENV=production enables secure cookies and checks the APP_URL hostname. PORT controls the loopback listener.

## Phase 1 checks

- Confirm guest redirects, validation, valid login, dropdown, sidebar and sign out. Check the role-specific Tag, Writer and Admin Area menus.
- Compare the 12 dashboard tiles after the 30-second count cache expires. The total counts exclude soft-deleted records on models using SoftDeletes.
- Local Chrome comparisons at 1366 x 850 and 390 x 844 matched the Laravel login and dashboard in full-page screenshots. The test used a disposable account with a PHP bcrypt hash. The fixture was removed after verification.

## Production process

Install dependencies and build as above. Set NODE_ENV=production, APP_URL to the public HTTPS admin origin and PORT to the private upstream port. Set the shared upload path and allow the service user to write the private .local directory. Run one PM2 process from the project directory with pm2 start dist/server.js --name dailyadin-admin and persist it using pm2 save. The login counters are in memory per process. Configure the local reverse proxy to terminate TLS and forward the original Host, overwrite X-Forwarded-Proto with the incoming scheme and X-Forwarded-For with the client IP, then proxy to 127.0.0.1:4100. Keep the main Laravel site serving the remaining routes during verification.
## Phase 2 verification

The same start command serves the editorial pages on /dashboard. Use the Bangla, Scroll News and Configuration sidebar groups. Category management and Menu Management require role 1. Publishing requires role 1, 2 or 6.

- Test the category filters, article editor, CKEditor image upload, tags, lock cancellation, preview links, status toggle and history. The news DELETE action mirrors the empty Laravel action. It leaves the article in place.
- Check category and subcategory lists, special categories, location filters, menu JSON and both scroll types. Division and district creation and all three location deletions return 403.
- FRONTEND_URL controls article links. CACHE_PREFIX must match Laravel's database cache prefix. Configure NEWS_REVALIDATION_URL and NEWS_REVALIDATION_SECRET together to enable frontend notifications. The local environment has no notification endpoint.
- Write tests used MariaDB temporary tables and an isolated upload folder. The running app uses the shared database and shared uploads. Edits from the running app persist.

## Phase 3 configuration and checks

Set PROTECTED_EMAILS to the comma-separated protected accounts from Laravel UserController before starting Node. Keep this value private. Set TEAM_ROOT to the writable Laravel storage/app/public/team folder. Both servers serve those images under /storage/team. Set CDN_URL for media links or leave it empty to use APP_URL. Install Chrome or Chromium on the server and set CHROME_PATH to its executable. The service account must be able to launch headless Chrome for PDF reports.

The local SQL dump lacked team_departments and team_members. The existing Laravel migration created both tables and seeded 11 departments and 77 members. Only for a database missing both tables, verify the Laravel database target and run this from the Laravel root once.

    php artisan migrate --path=database/migrations/2026_12_13_000000_create_team_tables.php --no-interaction

- As role 1 check user creation, role changes, deletion and restore, plus Team departments and members. Roles 1 and 6 can manage writers and tags. Other active users can still search tags from news forms.
- Check profile edits, photo upload and password change. Changing your own password signs you out. The admin password link uses the user edit form because the referenced Laravel password view is absent.
- Check media links, photo categories, album captions, videos, home video and star program. The empty Laravel album deletion action leaves the album intact.
- Check Manage Position ordering and special events, election data and Ramadan dates. The category home and inner links use the combined editor because the separate Laravel handlers are absent.
- Compare total hits, report date filters, user details, both PDF downloads and the Excel export.

## Phase 4 public API

The admin and all 55 API routes share the same Node process. Check http://127.0.0.1:4100/api/v1/health and http://127.0.0.1:4100/api/v1/home?include=lead,recent,national after startup. Reading an article increments its views unless the request includes count_view=0. Both counter POST routes update the shared database.

To preview with the existing Next.js app, run these commands in a separate PowerShell window from the dailyadin.com directory. The environment variable only applies in that shell.

    $env:BASE_URL = 'http://127.0.0.1:4100/api/v1'
    npm.cmd run dev -- --hostname 127.0.0.1 -p 4125

Open http://127.0.0.1:4125 and check the lead headline, national section, article, photos and videos. To repeat the comparison, run the following from dailyadinnode with PHP CLI, the sibling Laravel project and both local environments configured for the same populated MariaDB database.

    npm.cmd run test:api

The test uses Laravel's HTTP kernel and a loopback Express listener on port 4124. It checks status and parsed JSON, including field types and array order. It uses count_view=0 for ordinary article reads and temporary copies of bn_contents and bn_total_hits for counter tests. The database account needs temporary table privileges.

For production set ALLOWED_API_DOMAIN to the API hostname without a scheme or path. Keep FRONTEND_URL and CDN_URL consistent with Laravel. The reverse proxy must preserve the original Host and HTTPS scheme. Route /api/v1 and its subpaths to the Node process on the API virtual host, preserving the query string. Keep admin routes on the APP_URL host. Home responses use an in-process cache keyed by the shared Laravel revision, with 30 seconds of freshness and a 300-second maximum lifetime. Sitemap responses are cached for 120 seconds. Keep the current production upstream until the final comparison and cutover are approved.

## Phase 5 comparison

See [PHASE_5_CHECKLIST.md](PHASE_5_CHECKLIST.md) for page and endpoint results, test limits and the exceptions inherited from Laravel.

Run the checks sequentially from dailyadinnode on a local development machine with Chrome, Node 24, PHP CLI, Composer dependencies installed in the sibling Laravel project, and the populated local database. Both projects must use the same database. Laravel must run in its local environment. Install development dependencies with npm.cmd ci. The position editor loads jQuery UI from code.jquery.com.

    npm.cmd run test:admin
    npm.cmd run test:workflows
    npm.cmd run test:api

The comparison starts temporary loopback servers on 8126 and 4127. The workflow and API checks use 4123 and 4124. Keep these ports free. The comparison logs in with a temporary PHP bcrypt account and captures Chrome at desktop and mobile widths. Images, report files and diagnostics under .local/parity contain private admin data. Keep .local out of version control, web roots and deployment bundles. Inspect any nonzero pixel counts in results.json alongside the matching PNG pair. The runner returns failure on data, form or JavaScript errors. For a focused recheck run node tests/admin.cjs photo-category or another path substring. Filtered runs update the matching entries in results.json.

## Deployment environment

| Variables | Purpose |
|---|---|
| NODE_ENV, PORT, APP_URL, APP_TIMEZONE | Set production, the private port, HTTPS admin origin and Asia/Dhaka |
| DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME, DB_PASSWORD | Existing MySQL or MariaDB database and service credentials |
| SESSION_SECRET, SESSION_LIFETIME | Private random secret and session duration in minutes |
| ALLOWED_API_DOMAIN, FRONTEND_URL, CDN_URL | Public API host, site origin and optional media origin |
| UPLOAD_ROOT, TEAM_ROOT, CHROME_PATH | Writable shared media folders and Chrome executable |
| PROTECTED_EMAILS, CACHE_PREFIX | Protected accounts and the existing Laravel cache prefix |
| NEWS_REVALIDATION_URL, NEWS_REVALIDATION_SECRET | Optional paired frontend notification settings |
| WEB_APP_BASE_URL | Optional Team preview origin, defaults to https://www.dailyadin.com |

Before switching traffic, test the private upstream through both intended HTTPS hosts, check the shared media mounts and verify a test login. Keep the same public API origin used by Next.js. To roll back, restore the previous proxy upstreams and leave the database and media in place.

## Compiled deployment archive

In the source checkout run npm.cmd run preflight, npm.cmd run test:production and npm.cmd run release. Find the package and checksum under .local/releases. The package excludes secrets, test files, dependencies, uploads and the database. Use a new private release directory outside the public web root. On Linux with Node 24, PM2 and Chrome or Chromium installed, verify and extract the archive.

    sha256sum -c dailyadinnode.tar.gz.sha256
    tar -xzf dailyadinnode.tar.gz -C "$RELEASE_DIR"
    cd "$RELEASE_DIR"
    npm ci --omit=dev

Supply .env from the deployment secret store using .env.example as the key list. Use absolute Linux paths, NODE_ENV=production and a dedicated random SESSION_SECRET. The service account must be able to launch sandboxed Chrome and write .local/sessions and both shared media directories. Skip the TypeScript build for this archive.

    npm run preflight
    pm2 start deploy/ecosystem.config.cjs
    pm2 status dailyadin-admin
    curl -fsS -H "Host: api.dailyadin.com" -H "X-Forwarded-Proto: https" http://127.0.0.1:4100/api/v1/health

Adapt deploy/nginx.conf.example inside the two existing HTTPS virtual hosts. Keep a backup of the prior configuration. Check nginx -t before reload. Switch traffic after approval, verify both HTTPS hosts and run pm2 save. Restore the prior proxy configuration and reload if checks fail.
