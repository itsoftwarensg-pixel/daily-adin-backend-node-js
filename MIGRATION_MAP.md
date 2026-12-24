# Daily Adin migration map

**Approval checkpoint — 24 December 2026.** Source is `../admin.dailyadin.com`. Destination is `dailyadinnode`. Proposed stack is Express + TypeScript, server-rendered EJS, parameterized MySQL queries and the existing admin assets. The Next.js application in `../dailyadin.com` is the compatibility client. This audit contains no deployment or schema changes.

## Scope and evidence

Laravel registered 181 application web method/path entries (including the root redirect) and 55 public API entries. Counts group GET with HEAD and PUT with PATCH. The inventories below use the expanded Artisan router and controller source. API samples illustrate response structure from source. Local database verification succeeded on 24 December 2026. MariaDB 13.0.2 is running on 127.0.0.1:3306 and the existing Laravel MySQL settings successfully opened adin_bongo_db. All 75 table names and ordered column names match dailyadin-db.sql. Row counts match in 74 tables. The cache table has 1 live row versus 39 in the dump. This comparison covers structure and counts, not a row-by-row checksum. Live counts include 30,598 articles, 30,574 hit records, 39 categories, 18 users and 6 roles. All 18 stored passwords have the PHP bcrypt $2y$ prefix. No import was required. Use this existing database for Node. Live HTTP responses, existing-account login and screenshot parity remain to be verified.

The checked-in Laravel provider manifest refers to an unavailable Phiki provider. Route enumeration succeeded with separate temporary package/service manifests. For screenshot and HTTP baselines use isolated manifests again if the local installation still has this mismatch.

The main web router comments out ePaper pages, polls and both webstory resources. Their models/controllers/views remain. The sibling `../epaper/epaper.dailyadin.com` is its own Laravel app with editions, papers, maps and authentication. The proposed migration covers the active main admin and API. No standalone settings or role-management CRUD route is registered. User roles come from the roles table. Preserve the settings and role-dependent controls actually rendered.

## Existing behavior requiring a parity decision

- **News deletion.** DELETE /dashboard/bn-content/{bn_content} reaches an empty destroy method. The main Laravel controller does not delete a row. The proposed baseline preserves that behavior. Implementing actual deletion would change the editorial workflow.
- **Incomplete actions.** Fifteen registered web actions have no corresponding active controller method. The user-specific password form also references a missing Blade file. Profile password change is a separate route. The web inventory identifies each case for comparison.
- **Database version.** The SQL dump omits team_departments and team_members, while the application requires them. Both are defined in the later team migration. Both tables are also absent from the verified local database. The active team admin and API require a separate decision about provisioning the existing Laravel team migration before functional testing.

## Approval plan

| Gate | Deliverable | Acceptance check before the next gate |
|---|---|---|
| 1 | Express/TypeScript, existing MySQL connection, login/logout, EJS shell and dashboard | Confirm effective schema and hash format, existing active/inactive account behavior, CSRF, throttling, roles and redirects. Compare Laravel and Node screenshots at identical viewport, fonts, data and role. |
| 2 | News and history, edit locks and cancellation, publishing, categories, subcategories, special categories, locations, menus, breaking/general scroll | Compare full create/edit flows, validation, status, tag synchronization, history, filtering, ordering and upload URLs with isolated test records. |
| 3 | All remaining active web rows below, including profile, users/restore, reports and exports, team, writers/tags, positions, election, Ramadan, photo/video, media and dashboard totals | Check each role, form, AJAX response, file replacement and download. Compare PDF Bangla text and Excel cells. Confirm sidebar visibility separately from direct URL authorization. |
| 4 | All 55 public routes | Compare Laravel and Node HTTP status, content type, JSON keys/types, missing vs null fields, pagination, include permutations and errors on the same dataset. Exercise the existing Next.js client through the same host/base path. |
| 5 | Side-by-side verification, fixes and README | Check every inventory row, compare screenshots, verify shared media and editorial revalidation, test local run and PM2/reverse proxy deployment instructions with port and environment variable list. |

Each phase ends with its local run instructions, verified results and user checklist. Approval of this document authorizes Phase 1 only. Use a distinct Node port and session cookie, an isolated persistent session directory, the same MySQL database and the same upload roots. No new table is proposed. During parity checks use disposable records and avoid executing a mutation against the same starting row twice.

## Admin design, authentication and storage

- Render from `resources/views/layout/admin.blade.php`, login, dashboard, components and header/sidebar/footer partials. Preserve the active sidebar array's order, labels, icons and role branches. Keep the original Bootstrap, AdminLTE skin-blue, Font Awesome 4.5, Ionicons, Select2, iCheck, Pace, jQuery and editor assets under the same public URLs, including page-specific scripts, fonts and print styles. Serve frontend static files only. Legacy PHP configuration and connection scripts also exist inside public/adminAssets.
- Laravel web session guard authenticates users by email/password and excludes soft-deleted users. Status 1 is active. Login rotates session ID and redirects to the intended URL. Inactive users and logout invalidate the session and rotate CSRF. Guest redirect is /admin. Role middleware redirects to the dashboard with a flash on denial. Login has both the route throttle (5/minute) and a lowercased email + IP failure counter (5 attempts, 60 seconds). Preserve validation, old input, flashes, method spoofing and CSRF fields/headers. Local session driver is file, lifetime 120 minutes, payload encryption setting false. Cookie defaults are HttpOnly and SameSite=Lax. Preserve production HTTPS/proxy behavior.
- User.password has the Laravel hashed cast. Local bcrypt cost is 12. In Phase 1 verify PHP bcrypt fixtures including the existing prefix in Node, wrong-password rejection and Node-generated hashes in PHP. Keep stored credentials compatible in both directions. No password reset or bulk update.
- Outside local mode admin host must match APP_URL; API host must match ALLOWED_API_DOMAIN. Incorrect API host returns 403 with success=false and a message. Dashboard checks session and active status on every route. Route-level roles in the inventory supplement controller and Blade checks. Publishing is limited to 1,2,6; role 1 can override another editor's lock. User administration filters protected accounts, excludes role 1 from assignable roles, and supports soft delete/restore. Several delete handlers also check role 1 internally.
- Shared `public/uploads/<EnglishMonth><YYYY>/<sanitized-name>-<32 hex>.<ext>` maps to /uploads/... . Store the relative month/file in the same column. FileUploadHelper pairs extension with detected MIME, restricts filename characters, stores replacement before removing the previous file and confines deletion to the root. Keep per-form validation. CKEditor uses multipart upload and returns either uploaded/fileName/url JSON or its CKEditor 4 callback script. Existing media may use older paths. Preserve helper.uploadPath, uploadImagePath and CDN or asset URL resolution.
- Team photos use the public filesystem disk under team/, exposed at /storage/team/..., and can also use existing external photo values. Share this root as well as uploads. Reports use public/fonts. Keep UTF-8, Asia/Dhaka, BengaliDateHelper, custom helpers, timezone conversion, and localized text/digits throughout.
- Dashboard counts are cached for 30s by date. Sitemap data is cached for 120s. Home uses a revision plus the raw include value, stale-while-revalidate windows [30,300], a rebuild lock and X-Cache HIT/MISS. NewsCache.refresh rotates the revision and optionally posts articleId with a bearer secret to frontend revalidation after editorial changes. Check visibility of writes from either backend during coexistence.
- Local cache store and queue connection are database, mail transport is log. No application-scheduled task, job dispatch or mail send found. routes/console.php registers inspire. users:purge is a manual command accepting IDs, --ids, --all and --force. It was not executed. External crontabs, PM2 and service-manager configuration are outside the source evidence.

## Web routes

Blade identifiers below resolve as resources/views/<dots as directories>.blade.php. The role column shows additional route middleware. All /dashboard rows require an active authenticated user. Blank controller bodies and missing methods are recorded separately from working pages. A rendered PDF view is an export template.

| Method | URL | Route name | Controller action | Blade view or result | Route roles |
|---|---|---|---|---|---|
| GET / HEAD | `/` | — | Closure | Redirect to /admin | — |
| GET / HEAD | `/admin` | loginForm | AuthController@loginForm | admin.auth.login | — |
| POST | `/admin/login` | login | AuthController@login | redirect / redirect back | — |
| GET / HEAD | `/dashboard` | adminDashboard | AdminController@dashboard | admin.dashboard.index | — |
| GET / HEAD | `/dashboard/bn-content` | bn-content.index | BnContentController@index | admin.bn-content.index | — |
| POST | `/dashboard/bn-content` | bn-content.store | BnContentController@store | redirect | — |
| POST | `/dashboard/bn-content/cke-upload` | cke-upload | BnContentController@ckeUpload | CKEditor callback script or JSON | — |
| GET / HEAD | `/dashboard/bn-content/create` | bn-content.create | BnContentController@create | admin.bn-content.create | — |
| GET / HEAD | `/dashboard/bn-content/total-hits` | bnContentTopHitList | TotalHitController@bnContentTopHitList | admin.total-hit.index | — |
| GET / HEAD | `/dashboard/bn-content/uneditable-list` | uneditableList | BnContentController@uneditableList | admin.bn-content.uneditable | — |
| GET / HEAD | `/dashboard/bn-content/{bn_content}` | bn-content.show | BnContentController@show | Empty action | — |
| PUT / PATCH | `/dashboard/bn-content/{bn_content}` | bn-content.update | BnContentController@update | redirect | — |
| DELETE | `/dashboard/bn-content/{bn_content}` | bn-content.destroy | BnContentController@destroy | Empty action | — |
| POST | `/dashboard/bn-content/{bn_content}/cancel` | bn-content.cancel | BnContentController@cancel | redirect | — |
| POST | `/dashboard/bn-content/{bn_content}/cancel-editable` | cancelEditing | BnContentController@cancelEditing | redirect | — |
| GET / HEAD | `/dashboard/bn-content/{bn_content}/edit` | bn-content.edit | BnContentController@edit | admin.bn-content.edit | — |
| GET / HEAD | `/dashboard/bn-content/{id}/history` | bn-content.history | HistoryController@show | admin.bn-content.history | 1 |
| GET / HEAD | `/dashboard/bn-content/{id}/summary` | bn-content.summary | HistoryController@summary | JSON | 1 |
| POST | `/dashboard/bn-content/{id}/toggle-status` | bn-content.toggle-status | BnContentController@toggleContentStatus | JSON | 1,2,6 |
| GET / HEAD | `/dashboard/bn-scroll` | bn-scroll.index | BnScrollController@index | admin.bn-scroll.index | — |
| POST | `/dashboard/bn-scroll` | bn-scroll.store | BnScrollController@store | redirect | — |
| GET / HEAD | `/dashboard/bn-scroll/create` | bn-scroll.create | BnScrollController@create | admin.bn-scroll.create | — |
| GET / HEAD | `/dashboard/bn-scroll/{bn_scroll}` | bn-scroll.show | BnScrollController@show | Empty action | — |
| PUT / PATCH | `/dashboard/bn-scroll/{bn_scroll}` | bn-scroll.update | BnScrollController@update | redirect | — |
| DELETE | `/dashboard/bn-scroll/{bn_scroll}` | bn-scroll.destroy | BnScrollController@destroy | redirect | — |
| GET / HEAD | `/dashboard/bn-scroll/{bn_scroll}/edit` | bn-scroll.edit | BnScrollController@edit | admin.bn-scroll.edit | — |
| GET / HEAD | `/dashboard/category` | category.index | BnCategoryController@index | admin.category.index | 1 |
| POST | `/dashboard/category` | category.store | BnCategoryController@store | redirect | 1 |
| GET / HEAD | `/dashboard/category/create` | category.create | BnCategoryController@create | admin.category.create | 1 |
| GET / HEAD | `/dashboard/category/{category}` | category.show | BnCategoryController@show | Empty action | 1 |
| PUT / PATCH | `/dashboard/category/{category}` | category.update | BnCategoryController@update | redirect | 1 |
| DELETE | `/dashboard/category/{category}` | category.destroy | BnCategoryController@destroy | redirect | 1 |
| GET / HEAD | `/dashboard/category/{category}/edit` | category.edit | BnCategoryController@edit | admin.category.edit | 1 |
| GET / HEAD | `/dashboard/change-password` | adminChangePassword | AdminController@adminChangePassword | admin.profile.change-password | — |
| POST | `/dashboard/change-password` | adminUpdatePassword | AdminController@adminUpdatePassword | redirect / redirect back | — |
| GET / HEAD | `/dashboard/change-photo` | adminChangePhoto | AdminController@adminChangePhoto | admin.profile.change-photo | — |
| POST | `/dashboard/change-photo` | adminUpdatePhoto | AdminController@adminUpdatePhoto | redirect | — |
| GET / HEAD | `/dashboard/district` | district.index | BdDistrictController@index | admin.district.index | — |
| POST | `/dashboard/district` | district.store | BdDistrictController@store | Abort 403 | — |
| GET / HEAD | `/dashboard/district/create` | district.create | BdDistrictController@create | Abort 403 | — |
| GET / HEAD | `/dashboard/district/{district}` | district.show | BdDistrictController@show | Empty action | — |
| PUT / PATCH | `/dashboard/district/{district}` | district.update | BdDistrictController@update | redirect | — |
| DELETE | `/dashboard/district/{district}` | district.destroy | BdDistrictController@destroy | Abort 403 | — |
| GET / HEAD | `/dashboard/district/{district}/edit` | district.edit | BdDistrictController@edit | admin.district.edit | — |
| GET / HEAD | `/dashboard/division` | division.index | BdDivisionController@index | admin.division.index | — |
| POST | `/dashboard/division` | division.store | BdDivisionController@store | Abort 403 | — |
| GET / HEAD | `/dashboard/division/create` | division.create | BdDivisionController@create | Abort 403 | — |
| GET / HEAD | `/dashboard/division/{division}` | division.show | BdDivisionController@show | Empty action | — |
| PUT / PATCH | `/dashboard/division/{division}` | division.update | BdDivisionController@update | redirect | — |
| DELETE | `/dashboard/division/{division}` | division.destroy | BdDivisionController@destroy | Abort 403 | — |
| GET / HEAD | `/dashboard/division/{division}/edit` | division.edit | BdDivisionController@edit | admin.division.edit | — |
| GET / HEAD | `/dashboard/edit-profile` | adminEditProfile | AdminController@adminEditProfile | admin.profile.edit-profile | — |
| POST | `/dashboard/edit-profile` | adminUpdateProfile | AdminController@adminUpdateProfile | redirect | — |
| GET / HEAD | `/dashboard/get-subcategories` | getSubcategoriesByCategory | AdminApiController@getSubcategoriesByCategory | JSON | — |
| GET / HEAD | `/dashboard/get-upazilas` | getUpazilaByDistrict | AdminApiController@getUpazilaByDistrict | JSON | — |
| GET / HEAD | `/dashboard/home-video-section` | home-video-section.index | HomeVideoSectionController@index | admin.home-video-section.index | — |
| POST | `/dashboard/home-video-section` | home-video-section.store | HomeVideoSectionController@store | redirect / redirect back | — |
| GET / HEAD | `/dashboard/home-video-section/create` | home-video-section.create | HomeVideoSectionController@create | Handler missing | — |
| GET / HEAD | `/dashboard/home-video-section/{home_video_section}` | home-video-section.show | HomeVideoSectionController@show | Handler missing | — |
| PUT / PATCH | `/dashboard/home-video-section/{home_video_section}` | home-video-section.update | HomeVideoSectionController@update | Delegates to store, redirects back | — |
| DELETE | `/dashboard/home-video-section/{home_video_section}` | home-video-section.destroy | HomeVideoSectionController@destroy | Handler missing | — |
| GET / HEAD | `/dashboard/home-video-section/{home_video_section}/edit` | home-video-section.edit | HomeVideoSectionController@edit | redirect | — |
| GET / HEAD | `/dashboard/logout` | logout | AuthController@logout | redirect | — |
| GET / HEAD | `/dashboard/manage-position` | manage-position.index | BnManagePositionController@index | admin.manage-position.index | — |
| POST | `/dashboard/manage-position` | manage-position.store | BnManagePositionController@store | redirect / redirect back | — |
| GET / HEAD | `/dashboard/manage-position/category-combined` | manage-position.category-combined | BnManagePositionController@categoryCombined | admin.manage-position.category-combined | — |
| GET / HEAD | `/dashboard/manage-position/category-home` | manage-position.category-home | BnManagePositionController@categoryHome | Handler missing | — |
| GET / HEAD | `/dashboard/manage-position/category-inner` | manage-position.category-inner | BnManagePositionController@categoryInner | Handler missing | — |
| GET / HEAD | `/dashboard/manage-position/create` | manage-position.create | BnManagePositionController@create | Handler missing | — |
| GET / HEAD | `/dashboard/manage-position/lead` | manage-position.lead | BnManagePositionController@lead | admin.manage-position.lead | — |
| GET / HEAD | `/dashboard/manage-position/scroll` | manage-position.scroll | BnManagePositionController@scroll | admin.manage-position.scroll | — |
| GET / HEAD | `/dashboard/manage-position/search` | manage-position.search | BnManagePositionController@searchContent | JSON | — |
| GET / HEAD | `/dashboard/manage-position/search-tag` | manage-position.search-tag | BnManagePositionController@searchTag | JSON | — |
| GET / HEAD | `/dashboard/manage-position/special` | manage-position.special | BnManagePositionController@special | admin.manage-position.special | — |
| GET / HEAD | `/dashboard/manage-position/special-event` | manage-position.special-event | BnManagePositionController@specialEvent | admin.manage-position.special-event | — |
| GET / HEAD | `/dashboard/manage-position/special-event/create` | manage-position.special-event.create | BnManagePositionController@createSpecialEvent | admin.manage-position.special-event-form | — |
| GET / HEAD | `/dashboard/manage-position/special-event/{id}/edit` | manage-position.special-event.edit | BnManagePositionController@editSpecialEvent | admin.manage-position.special-event-form | — |
| POST | `/dashboard/manage-position/special-event/{id}/toggle-status` | manage-position.special-event.toggle-status | BnManagePositionController@toggleSpecialEventStatus | JSON | — |
| GET / HEAD | `/dashboard/manage-position/trending-tag` | manage-position.trending-tag | BnManagePositionController@trendingTag | admin.manage-position.trending-tag | — |
| GET / HEAD | `/dashboard/manage-position/{manage_position}` | manage-position.show | BnManagePositionController@show | redirect | — |
| PUT / PATCH | `/dashboard/manage-position/{manage_position}` | manage-position.update | BnManagePositionController@update | Handler missing | — |
| DELETE | `/dashboard/manage-position/{manage_position}` | manage-position.destroy | BnManagePositionController@destroy | Handler missing | — |
| GET / HEAD | `/dashboard/manage-position/{manage_position}/edit` | manage-position.edit | BnManagePositionController@edit | Handler missing | — |
| GET / HEAD | `/dashboard/media-file` | media-file.index | MediaFileController@index | admin.media-file.index | — |
| POST | `/dashboard/media-file` | media-file.store | MediaFileController@store | redirect | — |
| GET / HEAD | `/dashboard/media-file/create` | media-file.create | MediaFileController@create | admin.media-file.create | — |
| GET / HEAD | `/dashboard/menu` | menu.index | MenuController@index | admin.menu-management.index | 1 |
| POST | `/dashboard/menu-save` | menu.save | MenuController@saveMenu | redirect | 1 |
| GET / HEAD | `/dashboard/national-election-2026` | nationalElection2026 | ElectionController@nationalElection2026 | admin.election.election-2026 | — |
| POST | `/dashboard/national-election-2026/update` | nationalElection2026Update | ElectionController@nationalElection2026Update | redirect | — |
| GET / HEAD | `/dashboard/photo-album` | photo-album.index | PhotoAlbumController@index | admin.photo.album.index | — |
| POST | `/dashboard/photo-album` | photo-album.store | PhotoAlbumController@store | redirect / redirect back | — |
| GET / HEAD | `/dashboard/photo-album/create` | photo-album.create | PhotoAlbumController@create | admin.photo.album.create | — |
| GET / HEAD | `/dashboard/photo-album/{photo_album}` | photo-album.show | PhotoAlbumController@show | Empty action | — |
| PUT / PATCH | `/dashboard/photo-album/{photo_album}` | photo-album.update | PhotoAlbumController@update | redirect / redirect back | — |
| DELETE | `/dashboard/photo-album/{photo_album}` | photo-album.destroy | PhotoAlbumController@destroy | Empty action | — |
| GET / HEAD | `/dashboard/photo-album/{photo_album}/edit` | photo-album.edit | PhotoAlbumController@edit | admin.photo.album.edit | — |
| GET / HEAD | `/dashboard/photo-category` | photo-category.index | PhotoCategoryController@index | admin.photo.category.index | — |
| POST | `/dashboard/photo-category` | photo-category.store | PhotoCategoryController@store | redirect | — |
| GET / HEAD | `/dashboard/photo-category/create` | photo-category.create | PhotoCategoryController@create | admin.photo.category.create | — |
| GET / HEAD | `/dashboard/photo-category/{photo_category}` | photo-category.show | PhotoCategoryController@show | Empty action | — |
| PUT / PATCH | `/dashboard/photo-category/{photo_category}` | photo-category.update | PhotoCategoryController@update | redirect | — |
| DELETE | `/dashboard/photo-category/{photo_category}` | photo-category.destroy | PhotoCategoryController@destroy | redirect | — |
| GET / HEAD | `/dashboard/photo-category/{photo_category}/edit` | photo-category.edit | PhotoCategoryController@edit | admin.photo.category.edit | — |
| GET / HEAD | `/dashboard/profile` | adminProfile | AdminController@adminProfile | admin.profile.index | — |
| GET / HEAD | `/dashboard/ramadan-time` | ramadan.index | RamadanTimeController@index | admin.ramadan.index | — |
| POST | `/dashboard/ramadan-time` | ramadan.update | RamadanTimeController@update | redirect / redirect back | — |
| GET / HEAD | `/dashboard/report` | report.index | ReportController@index | admin.report.index | — |
| GET / HEAD | `/dashboard/report/export-excel` | report.export-excel | ReportController@exportExcel | download | — |
| GET / HEAD | `/dashboard/report/export-pdf` | report.export-pdf | ReportController@exportPdf | admin.report.pdf | — |
| GET / HEAD | `/dashboard/report/{user}` | report.show | ReportController@show | admin.report.show | — |
| GET / HEAD | `/dashboard/report/{user}/contents` | report.contents | ReportController@userContents | admin.report.content-list | — |
| GET / HEAD | `/dashboard/report/{user}/export-pdf` | report.export-user-pdf | ReportController@exportUserPdf | admin.report.user-pdf | — |
| GET / HEAD | `/dashboard/special-category` | special-category.index | BnSpecialCategoryController@index | admin.special-category.index | 1 |
| POST | `/dashboard/special-category` | special-category.store | BnSpecialCategoryController@store | redirect | 1 |
| GET / HEAD | `/dashboard/special-category/create` | special-category.create | BnSpecialCategoryController@create | admin.special-category.create | 1 |
| GET / HEAD | `/dashboard/special-category/{special_category}` | special-category.show | BnSpecialCategoryController@show | Empty action | 1 |
| PUT / PATCH | `/dashboard/special-category/{special_category}` | special-category.update | BnSpecialCategoryController@update | redirect | 1 |
| DELETE | `/dashboard/special-category/{special_category}` | special-category.destroy | BnSpecialCategoryController@destroy | redirect | 1 |
| GET / HEAD | `/dashboard/special-category/{special_category}/edit` | special-category.edit | BnSpecialCategoryController@edit | admin.special-category.edit | 1 |
| GET / HEAD | `/dashboard/star-program` | star-program.index | StarProgramController@index | admin.star-program.index | — |
| POST | `/dashboard/star-program` | star-program.store | StarProgramController@store | redirect / redirect back | — |
| GET / HEAD | `/dashboard/star-program/create` | star-program.create | StarProgramController@create | Handler missing | — |
| GET / HEAD | `/dashboard/star-program/{star_program}` | star-program.show | StarProgramController@show | Handler missing | — |
| PUT / PATCH | `/dashboard/star-program/{star_program}` | star-program.update | StarProgramController@update | Handler missing | — |
| DELETE | `/dashboard/star-program/{star_program}` | star-program.destroy | StarProgramController@destroy | Handler missing | — |
| GET / HEAD | `/dashboard/star-program/{star_program}/edit` | star-program.edit | StarProgramController@edit | Handler missing | — |
| GET / HEAD | `/dashboard/sub-category` | sub-category.index | BnSubCategoryController@index | admin.sub-category.index | 1 |
| POST | `/dashboard/sub-category` | sub-category.store | BnSubCategoryController@store | redirect | 1 |
| GET / HEAD | `/dashboard/sub-category/create` | sub-category.create | BnSubCategoryController@create | admin.sub-category.create | 1 |
| GET / HEAD | `/dashboard/sub-category/{sub_category}` | sub-category.show | BnSubCategoryController@show | Empty action | 1 |
| PUT / PATCH | `/dashboard/sub-category/{sub_category}` | sub-category.update | BnSubCategoryController@update | redirect | 1 |
| DELETE | `/dashboard/sub-category/{sub_category}` | sub-category.destroy | BnSubCategoryController@destroy | redirect | 1 |
| GET / HEAD | `/dashboard/sub-category/{sub_category}/edit` | sub-category.edit | BnSubCategoryController@edit | admin.sub-category.edit | 1 |
| GET / HEAD | `/dashboard/tag` | tag.index | TagController@index | admin.tag.index | 1,6 |
| POST | `/dashboard/tag` | tag.store | TagController@store | redirect | 1,6 |
| POST | `/dashboard/tag-store` | tagStoreApi | AdminApiController@tagStore | Handler missing | — |
| GET / HEAD | `/dashboard/tag/create` | tag.create | TagController@create | admin.tag.create | 1,6 |
| GET / HEAD | `/dashboard/tag/search` | tagSearch | AdminApiController@tagSearch | JSON | — |
| GET / HEAD | `/dashboard/tag/{tag}` | tag.show | TagController@show | Empty action | 1,6 |
| PUT / PATCH | `/dashboard/tag/{tag}` | tag.update | TagController@update | redirect | 1,6 |
| DELETE | `/dashboard/tag/{tag}` | tag.destroy | TagController@destroy | redirect | 1,6 |
| GET / HEAD | `/dashboard/tag/{tag}/edit` | tag.edit | TagController@edit | admin.tag.edit | 1,6 |
| GET / HEAD | `/dashboard/team` | team.index | TeamController@index | admin.team.index | 1 |
| POST | `/dashboard/team/departments` | team.departments.store | TeamController@saveDepartment | redirect back | 1 |
| PUT | `/dashboard/team/departments/{department}` | team.departments.update | TeamController@saveDepartment | redirect back | 1 |
| DELETE | `/dashboard/team/departments/{department}` | team.departments.destroy | TeamController@deleteDepartment | redirect back | 1 |
| POST | `/dashboard/team/members` | team.members.store | TeamController@saveMember | redirect back | 1 |
| PUT | `/dashboard/team/members/{member}` | team.members.update | TeamController@saveMember | redirect back | 1 |
| DELETE | `/dashboard/team/members/{member}` | team.members.destroy | TeamController@deleteMember | redirect back | 1 |
| GET / HEAD | `/dashboard/upazila` | upazila.index | BdUpazilaController@index | admin.upazila.index | — |
| POST | `/dashboard/upazila` | upazila.store | BdUpazilaController@store | redirect | — |
| GET / HEAD | `/dashboard/upazila/create` | upazila.create | BdUpazilaController@create | admin.upazila.create | — |
| GET / HEAD | `/dashboard/upazila/{upazila}` | upazila.show | BdUpazilaController@show | Empty action | — |
| PUT / PATCH | `/dashboard/upazila/{upazila}` | upazila.update | BdUpazilaController@update | redirect | — |
| DELETE | `/dashboard/upazila/{upazila}` | upazila.destroy | BdUpazilaController@destroy | Abort 403 | — |
| GET / HEAD | `/dashboard/upazila/{upazila}/edit` | upazila.edit | BdUpazilaController@edit | admin.upazila.edit | — |
| GET / HEAD | `/dashboard/user` | user.index | UserController@index | admin.user.index | 1 |
| POST | `/dashboard/user` | user.store | UserController@store | redirect | 1 |
| GET / HEAD | `/dashboard/user/create` | user.create | UserController@create | admin.user.create | 1 |
| POST | `/dashboard/user/{id}/change-password` | userPasswordUpdate | UserController@userPasswordUpdate | redirect | 1 |
| GET / HEAD | `/dashboard/user/{user}` | user.show | UserController@show | Empty action | 1 |
| PUT / PATCH | `/dashboard/user/{user}` | user.update | UserController@update | redirect | 1 |
| DELETE | `/dashboard/user/{user}` | user.destroy | UserController@destroy | redirect | 1 |
| GET / HEAD | `/dashboard/user/{user}/change-password` | userPasswordEdit | UserController@userPasswordEdit | admin.user.changePassword (view missing) | 1 |
| GET / HEAD | `/dashboard/user/{user}/edit` | user.edit | UserController@edit | admin.user.edit | 1 |
| POST | `/dashboard/user/{user}/restore` | userRestore | UserController@userRestore | redirect | 1 |
| GET / HEAD | `/dashboard/video` | video.index | VideoController@index | admin.video.index | — |
| POST | `/dashboard/video` | video.store | VideoController@store | redirect / redirect back | — |
| GET / HEAD | `/dashboard/video/create` | video.create | VideoController@create | admin.video.create | — |
| GET / HEAD | `/dashboard/video/{video}` | video.show | VideoController@show | Empty action | — |
| PUT / PATCH | `/dashboard/video/{video}` | video.update | VideoController@update | redirect / redirect back | — |
| DELETE | `/dashboard/video/{video}` | video.destroy | VideoController@destroy | redirect | — |
| GET / HEAD | `/dashboard/video/{video}/edit` | video.edit | VideoController@edit | admin.video.edit | — |
| GET / HEAD | `/dashboard/writer` | writer.index | WriterController@index | admin.writer.index | 1,6 |
| POST | `/dashboard/writer` | writer.store | WriterController@store | redirect | 1,6 |
| GET / HEAD | `/dashboard/writer/create` | writer.create | WriterController@create | admin.writer.create | 1,6 |
| GET / HEAD | `/dashboard/writer/{writer}` | writer.show | WriterController@show | Empty action | 1,6 |
| PUT / PATCH | `/dashboard/writer/{writer}` | writer.update | WriterController@update | redirect | 1,6 |
| DELETE | `/dashboard/writer/{writer}` | writer.destroy | WriterController@destroy | redirect | 1,6 |
| GET / HEAD | `/dashboard/writer/{writer}/edit` | writer.edit | WriterController@edit | admin.writer.edit | 1,6 |

**Registered with missing handlers:** home-video-section.create, home-video-section.show, home-video-section.destroy, manage-position.category-home, manage-position.category-inner, manage-position.create, manage-position.update, manage-position.destroy, manage-position.edit, star-program.create, star-program.show, star-program.update, star-program.destroy, star-program.edit, tagStoreApi. Confirm their observed HTTP behavior before changing any of these registrations. In particular, tag-store registers tagStore while AdminApiController declares storeTag.

### Dashboard JSON and files

Tag search accepts q and returns [{id,name}]. Category-dependent subcategories accept category_id and return [{id,name}]. District-dependent upazilas accept district_id and return [{id,name,name_bn}]. Unknown parents yield []. Position searches return [{id,label,value}]. History summary returns {content_id,histories:[{time,updated_by,created_by}]}. Report content pagination serves an HTML partial. Report exports return PDF or XLSX downloads. Preserve multipart file names and CKEditor response selection. The public endpoints have a different contract below.

## Public API

GET includes HEAD. All paths start with /api/v1. Schema notation: OK(X) means `{"success":true,"data":X}`. Page(X) means `{"success":true,"data":{"from":1,"per_page":10,"current_page":1,"last_page":1,"to":1,"total":1,"data":[X]}}`; empty pages can have null bounds. Resource names refer to the field dictionary below. Examples use illustrative values. Every query is optional unless the underlying action requires a value for a particular result.

| Method and path | Controller action | Query / input | Success shape |
|---|---|---|---|
| GET `/api/v1/archive` | BnContentController@getArchive | page, limit, keyword, date_start, date_end, category_id, division_id, district_id, upazila_id, writer_id | `Page(BnContent)` |
| GET `/api/v1/breaking-news` | BnScrollController@index | — | `OK([{id,heading,type,type_label}])` |
| GET `/api/v1/categories` | BnCategoryController@getCategories | include | `OK([BnCategory])` |
| GET `/api/v1/categories/slug/{slug}` | BnCategoryController@getCategoryBySlug | include | `OK(BnCategory)` |
| GET `/api/v1/categories/slug/{slug}/subcategories` | BnCategoryController@getSubcategoriesBySlug | include | `OK([BnSubcategory])` |
| GET `/api/v1/categories/{id}` | BnCategoryController@getCategory | include | `OK(BnCategory)` |
| GET `/api/v1/categories/{id}/subcategories` | BnCategoryController@getSubcategories | include | `OK([BnSubcategory])` |
| GET `/api/v1/content-search` | BnContentController@contentSearch | heading, page, limit | `Page(BnContent) or OK([])` |
| GET `/api/v1/contents` | BnContentController@getContents | page, limit, for, id, slug, include | `Page(BnContent)` |
| GET `/api/v1/contents/latest-popular` | BnHomeController@getLatestOrPopular | include=latest,popular | `OK({recent:{name,url,contents:[]},popular:{name,url,contents:[]}})` |
| GET `/api/v1/contents/{id}` | BnContentController@getContent | include, count_view | `OK(BnContent detail)` |
| POST `/api/v1/contents/{id}/share` | BnContentController@recordShare | no body | `OK({share_count:1})` |
| POST `/api/v1/contents/{id}/view` | BnContentController@recordView | no body | `204, empty body` |
| GET `/api/v1/datetime-bn` | DateTimeController@index | — | `OK(string with localized date)` |
| GET `/api/v1/districts` | BnDistrictController@getDistricts | include | `OK([BnDistrict])` |
| GET `/api/v1/districts/slug/{slug}` | BnDistrictController@getDistrictBySlug | include | `OK(BnDistrict)` |
| GET `/api/v1/districts/slug/{slug}/upazilas` | BnDistrictController@getUpazilasBySlug | include | `OK([BnUpazila])` |
| GET `/api/v1/districts/{id}` | BnDistrictController@getDistrict | include | `OK(BnDistrict)` |
| GET `/api/v1/districts/{id}/upazilas` | BnDistrictController@getUpazilas | include | `OK([BnUpazila])` |
| GET `/api/v1/divisions` | BnDivisionController@getDivisions | include | `OK([BnDivision])` |
| GET `/api/v1/divisions/slug/{slug}` | BnDivisionController@getDivisionBySlug | include | `OK(BnDivision)` |
| GET `/api/v1/divisions/slug/{slug}/districts` | BnDivisionController@getDistrictsBySlug | include | `OK([BnDistrict])` |
| GET `/api/v1/divisions/{id}` | BnDivisionController@getDivision | include | `OK(BnDivision)` |
| GET `/api/v1/divisions/{id}/districts` | BnDivisionController@getDistricts | include | `OK([BnDistrict])` |
| GET `/api/v1/election` | ElectionController@electionData | — | `{status:true,title,slug,data:decoded dataset}` |
| GET `/api/v1/health` | Closure | — | `{"success":true,"status":"ok"}` |
| GET `/api/v1/home` | BnHomeController@index | include | `OK([]) by default; e.g. OK({lead:{name:"Lead News",url:null,contents:[]}})` |
| GET `/api/v1/menu` | MenuController@index | — | `OK(decoded menuItems JSON); {success:false,data:[]} if absent` |
| GET `/api/v1/photos` | PhotoController@index | page, limit | `Page(PhotoAlbum)` |
| GET `/api/v1/photos/category/{id}` | PhotoController@categoryAlbums | page, limit | `{data:[PhotoAlbum],links:{first,last,prev,next},meta:{current_page,from,last_page,links,path,per_page,to,total}}` |
| GET `/api/v1/photos/{id}` | PhotoController@details | — | `{data:PhotoAlbum}` |
| GET `/api/v1/ramadan` | RamadanTimeController@index | — | `OK({title,hijri_year,ramadan_start_date,name,footnote,days:[],division_offsets:[]})` |
| GET `/api/v1/sitemaps` | SitemapController@index | — | `{success:true,status:200,data:[{loc,lastmod}],message:string}` |
| GET `/api/v1/sitemaps/categories` | SitemapController@categories | — | `{success:true,status:200,data:[{loc}],message:string}` |
| GET `/api/v1/sitemaps/category/{slug}` | SitemapController@categoryArticles | — | `{success:true,status:200,data:[{loc,lastmod}],message:string}` |
| GET `/api/v1/sitemaps/news` | SitemapController@news | — | `{success:true,status:200,data:[{loc,publication_date,title}],message:string}` |
| GET `/api/v1/sitemaps/photos` | SitemapController@photos | — | `{success:true,status:200,data:[{loc,lastmod}],message:string}` |
| GET `/api/v1/sitemaps/sub-categories` | SitemapController@subcategories | — | `{success:true,status:200,data:[{loc}],message:string}` |
| GET `/api/v1/sitemaps/topics` | SitemapController@topics | — | `{success:true,status:200,data:[{loc,lastmod}],message:string}` |
| GET `/api/v1/sitemaps/videos` | SitemapController@videos | — | `{success:true,status:200,data:[{loc,lastmod}],message:string}` |
| GET `/api/v1/subcategories/slug/{catSlug}/{subSlug}` | BnSubcategoryController@getSubCategoryBySlug | include | `OK(BnSubcategory)` |
| GET `/api/v1/subcategories/slug/{slug}` | BnSubcategoryController@getSubCategoryBySlug | include | `OK(BnSubcategory)` |
| GET `/api/v1/subcategories/{id}` | BnSubcategoryController@getSubcategory | include | `OK(BnSubcategory)` |
| GET `/api/v1/tags` | TagController@getTags | page, limit, include, search | `Page(Tag)` |
| GET `/api/v1/tags/slug/{slug}` | TagController@getTagBySlug | include | `OK(Tag)` |
| GET `/api/v1/tags/{id}` | TagController@getTag | include | `OK(Tag)` |
| GET `/api/v1/team` | TeamController@index | — | `OK({leadership:[Member],digitalLead:Member or null,departments:[{id:slug,title,members:[Member]}]})` |
| GET `/api/v1/upazilas/slug/{districtSlug}/{upazilaSlug}` | BnUpazilaController@getUpazilaByDistrictAndSlug | include | `OK(BnUpazila)` |
| GET `/api/v1/upazilas/slug/{slug}` | BnUpazilaController@getUpazilaBySlug | include | `OK(BnUpazila)` |
| GET `/api/v1/upazilas/{id}` | BnUpazilaController@getUpazila | include | `OK(BnUpazila)` |
| GET `/api/v1/videos` | VideoController@index | category_id, page, limit | `Page(Video)` |
| GET `/api/v1/videos/{id}` | VideoController@details | — | `{data:Video}` |
| GET `/api/v1/writers` | WriterController@getWriters | page, limit, include | `Page(Writer)` |
| GET `/api/v1/writers/slug/{slug}` | WriterController@getWriterBySlug | include | `OK(Writer)` |
| GET `/api/v1/writers/{id}` | WriterController@getWriter | include | `OK(Writer)` |

### Response and request details

Numeric and slug constraints are endpoint-specific in routes/api.php. Taxonomy/location slugs use [a-z-]+, tag/writer slug routes are unrestricted, and shares require a positive decimal ID without leading zeros. Preserve route order, notably latest-popular before contents/{id}. Collection and detail resources branch on the action name, include parameter and loaded relations. Preserve Laravel omissions, empty arrays, nulls, URL construction and serialized date formats.

Article detail increments views unless count_view=0. For comparisons use count_view=0 and test the counter separately. View and share operations lock the published content row inside a transaction. Views update bn_total_hits; shares increment bn_contents.share_count. Contents, archive and content-search clamp limit to 10–100; photos to 1–20; videos, tags and writers to 1–50. Contents accepts for=category,subcategory,division,district,upazila,writer,tag. Tag filtering uses id. Home interprets comma-separated selections including lead, scroll, scroll_pos, trending_tag, recent, popular, special_event, special, photo, video, home_video, star_program and dynamic category/subcategory/tag aliases. The Next.js request builders in ../dailyadin.com/lib/api/api-endpoints.ts exercise both nested slug routes and /contents/?for=... .

Bootstrap API errors include success:false, data:[] and message on 404/500. Validation 422 adds errors. Some controllers override this, including video category 422, missing election dataset 404 and sitemap category 404 (numeric status and null data). The debug setting affects 500 messages. Test error responses per route.

Member fields are id, name, role, photo, fillPortrait and portraitClassName. Ramadan days contain day, enDate, sehri_end, iftar, fajr, duhr, asr, maghrib, isha and status. Inactive days are filtered. Division offsets contain division_en_name, division_bn_name and time_offset_minute.

### Resource field dictionary

Field names below span the resource's branches and nested objects. See the named resource in app/Http/Resources for which fields appear together. List and article detail projections differ.

- **BnCategory** — id, name, name_bn, alias, photo, full_url, subcategories, meta_title, meta_keywords, meta_description, description, contents, position_contents

- **BnContent** — id, sub_heading, heading, description, created_at, created_at_bangla, full_image_path, full_url, categoryName, writer, category_id, sub_category_id, writer, meta_keywords, meta_title, meta_description, content_brief, content_details, initial, bg_image_caption, all_tags, tag_ids, sound_path, video_path, is_timeline, share_count, related_content, content_url, updated_at, updated_at_bangla, tags, category, next_ids, custom_writer, name, alias, photo, custom_writer

- **BnDistrict** — id, name, name_bn, alias, photo, full_url, meta_title, meta_keywords, meta_description, description, division, upazilas, contents

- **BnDivision** — id, name, name_bn, alias, photo, full_url, meta_title, meta_keywords, meta_description, description, districts, contents

- **BnSubcategory** — id, name, alias, sorting, photo, full_url, meta_title, meta_keywords, meta_description, description, category, contents

- **BnUpazila** — id, name, name_bn, alias, photo, full_url, meta_title, meta_keywords, meta_description, description, district, division, contents

- **HomeVideoSection** — id, heading, embed_code, video_id, type, is_live, status, created_at, updated_at

- **PhotoAlbum** — id, name, name_bn, description, description_bn, photographer_name, photographer_name_bn, feature_image, created_at, created_at_bangla, category, contents

- **Photo** — id, image, caption, photographer, created_at

- **StarProgram** — identity, details, quote, photo_path, video_link, video_id, status

- **Tag** — id, name, alias, sorting, photo, full_url, description, meta_title, meta_keywords, meta_description, status, created_at, updated_at, contents

- **Video** — id, title, embed_code, description, thumbnail, video_category_id, video_category_name, created_at, created_at_bangla

- **Writer** — id, name, alias, title, photo, full_url, description, status, created_at, updated_at, contents

## Database inventory

The following columns come from CREATE TABLE declarations in dailyadin-db.sql. All dump tables are included so legacy names remain distinguishable. Team table definitions come from the later migration and are absent locally. Confirm live metadata, defaults, indexes, constraints and table/column casing before Phase 1. Never run the Laravel migrations or ORM schema synchronization against the shared DB as part of starting Node.

| Table | Model or source | Columns |
|---|---|---|
| `audit_bn_content` | Dump | AuditTrailID, UserInfo, ActionType, TableName, RemoteIP, RequestFileName, QueryDetails, DateTimeOccured |
| `audit_photo` | Dump | AuditTrailID, UserInfo, ActionType, TableName, TableContentID, RemoteIP, RequestFileName, QueryDetails, DateTimeOccured |
| `bd_districts` | BdDistrict | id, division_id, name, name_bn, alias, meta_title, meta_keywords, meta_description, description, photo, created_at, updated_at |
| `bd_divisions` | BdDivision | id, name, name_bn, alias, meta_title, meta_keywords, meta_description, description, photo, created_at, updated_at |
| `bd_upazilas` | BdUpazila | id, district_id, name, name_bn, alias, meta_title, meta_keywords, meta_description, description, photo, created_at, updated_at |
| `bn_advertisement` | Dump | ID, Name, Dimension, Ad_code, Image_path, Link, Ad_type, Deletable |
| `bn_breaking` | Dump | BreakingID, BreakingHead, DateTimeInserted, Deletable |
| `bn_categories` | BnCategory | id, name, alias, meta_title, meta_keywords, meta_description, description, sorting, photo, status, created_at, updated_at, deleted_at |
| `bn_content_editing_history` | Dump | ID, ContentID, ContentSubHeadingNew, ContentSubHeadingOld, ContentHeadingNew, ContentHeadingOld, ContentDetailsNew, ContentDetailsOld, BGImagePathNew, BGImagePathOld, created_by, updated_by, DateTimeInserted, DateTimeUpdated |
| `bn_content_histories` | BnContentHistory | id, bn_content_id, user_id, action, changes, created_at, updated_at |
| `bn_content_schedule` | Dump | ContentID, CategoryID, TopHome, TopInner, SubCategoryID, SubCategoryIDPos, SpecialCategoryID, SpecialCategoryIDPos, DistrictID, DistrictIDPos, ContentSubHeading, ContentHeading, WritersID, Writers, Initial, ContentBrief, ContentDetails, ImageThumbPath, ImageSMPath, ImageSMPathCaption, ImageBGPath, ImageBGPathCaption, TagName, SoundPath, VideoPath, ShowContent, ShowInScroll, Editable, PrevContentID, URLAlies, DateTimeInserted, DateTimeUpdated, Deletable |
| `bn_content_tag` | BnContentTag | id, bn_content_id, tag_id, created_at, updated_at |
| `bn_contents` | BnContent | id, category_id, secondary_category_ids, category_home_position, category_inner_position, sub_category_id, sub_category_id_pos, special_category_id, special_category_position, district_id, district_id_old, district_id_pos, upazila_id, sub_heading, heading, is_custom_url, custom_url, writer_id, writers, initial, meta_keywords, meta_title, meta_description, content_brief, content_details, sm_image_path, bg_image_path, webp_image_path, bg_image_caption, bg_image_alt_text, all_tags, tag_ids, sound_path, video_path, show_content, show_in_scroll, show_in_latest, show_in_menu, show_in_mobile, editable, editing_by, editing_by_id, editing_started_at, timeline_tag_id, is_timeline, share_count, related_content, content_url, e_paper_date, ip_address, created_by_old, updated_by_old, created_by, updated_by, created_at, updated_at, deleted_at |
| `bn_manage_category_positions` | Dump | ID, HomePosition, InnerPosition |
| `bn_manage_positions` | BnManagePosition | id, position_type, position_type_id, max_content, ids, created_at, updated_at |
| `bn_manage_positions2` | Dump | id, position_type, position_type_id, ids, created_at, updated_at |
| `bn_manage_positions_old` | Dump | id, SpecialTop |
| `bn_manage_scroll_positions` | Dump | id, scroll_ids |
| `bn_manage_special_event` | BnManageSpecialEvent | id, event_name, event_url, news_ids, active_status |
| `bn_manage_top` | Dump | id, specialTop |
| `bn_manage_trending_tag_positions` | Dump | id, TrendingTagIDs |
| `bn_pages` | Dump | ID, Name, Alias, Description, MetaTitle, MetaKeywords, MetaDescription, Priority, ImagePath, ShowData, Deletable |
| `bn_scrolls` | BnScroll | id, sorting, type, heading, end_time, updated_by, created_by, created_at, updated_at, deleted_at |
| `bn_special_categories` | BnSpecialCategory | id, name, alias, end_note, description, sorting, image_icon, image_menu, image_cover_home, image_cover_inner, status, created_at, updated_at, deleted_at |
| `bn_sub_categories` | BnSubCategory | id, category_id, name, alias, meta_title, meta_keywords, meta_description, description, sorting, photo, status, created_at, updated_at, deleted_at |
| `bn_tag` | Dump | TagID, Name, Alias, Description, MetaTitle, MetaKeywords, MetaDescription, Priority, ImagePath, ShowData, Deletable, created_at, updated_at |
| `bn_total_hits` | BnTotalHit | bn_content_id, total_hits, hitcount |
| `bn_totalhit` | Dump | ContentID, TotalHit, hitcount |
| `cache` | Laravel infrastructure | key, value, expiration |
| `cache_locks` | Laravel infrastructure | key, owner, expiration |
| `categories_old` | Dump | id, sort, category_name, slug, image, status, created_at, updated_at |
| `com_monthly_image_folder` | Dump | FolderID, FolderName, ImageFolderName |
| `econ_sub_cat` | Dump | SubCatID, subCatName, subCatAlias, Deletable |
| `elections` | Election | id, title, name, slug, data, status, created_at, updated_at |
| `epaper_pages` | EpaperPage | id, path, created_at, updated_at, deleted_at |
| `failed_jobs` | Laravel infrastructure | id, uuid, connection, queue, payload, exception, failed_at |
| `home_video_sections` | HomeVideoSection | id, heading, embed_code, type, is_live, status, created_at, updated_at |
| `job_batches` | Laravel infrastructure | id, name, total_jobs, pending_jobs, failed_jobs, failed_job_ids, options, cancelled_at, created_at, finished_at |
| `jobs` | Laravel infrastructure | id, queue, payload, attempts, reserved_at, available_at, created_at |
| `media_files` | MediaFile | id, path, type, created_at, updated_at, deleted_at |
| `menus` | Menu | id, menuItems, defaultMenuItems, created_at, updated_at |
| `migrations` | Laravel infrastructure | id, migration, batch |
| `p_advt` | Dump | AdvtImageID, Position, Caption, URL, ImagePath, Deletable |
| `p_album` | Dump | AlbumID, AlbumType, AlbumName, AlbumNameBN, Description, DescriptionBN, PhotographerName, PhotographerNameBN, ImagePath, Deletable, DateTimeInserted, DateTimeUpdated |
| `p_album_hit` | Dump | AlbumID, TotalHit |
| `p_category` | Dump | CategoryID, CategoryName, CategorySlug, Description, ImagePath, Deletable |
| `p_manual_photo` | Dump | MannualImageID, ImagePath, Deletable |
| `p_photo` | Dump | PhotoID, AlbumID, CategoryID, Caption, Photographer, ImagePath, ImageType, PhotoOfTheDay, ShowAtHome, DateTimeInserted, DateTimeUpdated, ContentID, Deletable |
| `p_photo_hit` | Dump | PhotoID, TotalHit |
| `p_podcast` | Dump | ID, CategoryID, Heading, EmbedCode, Description, ImagePath, Deletable, DatetimeInserted, DatetimeUpdated |
| `p_podcast_category` | Dump | CategoryID, CategoryName, ImagePath, Deletable |
| `password_reset_tokens` | Laravel infrastructure | email, token, created_at |
| `pdf_document` | Dump | PdfID, PdfPath, DateTimeInserted, DateTimeUpdated, Deletable |
| `personal_access_tokens` | Laravel infrastructure | id, tokenable_type, tokenable_id, name, token, abilities, last_used_at, expires_at, created_at, updated_at |
| `photo_albums` | PhotoAlbum | id, photo_category_id, name, name_bn, description, description_bn, photographer_name, photographer_name_bn, image, status, created_at, updated_at, deleted_at |
| `photo_categories` | PhotoCategory | id, name, slug, description, image, status, created_at, updated_at, deleted_at |
| `photos` | Photo | id, photo_album_id, caption, photographer, image, photo_of_the_day, show_at_home, status, created_at, updated_at, deleted_at |
| `polls` | Poll | id, question_bn, question_en, description_bn, description_en, option_yes, option_no, option_no_comment, photo, status, created_at, updated_at, deleted_at |
| `ramadan_times` | RamadanTime | id, title, name, hijri_year, ramadan_start_date, days, division_offsets, footnote, status, created_at, updated_at |
| `redirects` | Dump | id, old_url, new_url, created_at |
| `roles` | Role | id, name, status, created_at, updated_at, deleted_at |
| `sessions` | Laravel infrastructure | id, user_id, ip_address, user_agent, payload, last_activity |
| `star_programs` | StarProgram | id, identity, details, quote, photo, video_link, status, created_at, updated_at |
| `tags` | Tag | id, name, alias, description, meta_title, meta_keywords, meta_description, sorting, image, status, created_at, updated_at, deleted_at, contents_count |
| `url_redirects` | Dump | id, old_url, new_url, created_at |
| `users` | User | id, name, email, email_verified_at, photo, role_id, phone, password, status, remember_token, created_at, updated_at, deleted_at |
| `v_category` | Dump | CategoryID, CategoryName, ImagePath, Deletable |
| `v_video` | Dump | id, video_category_id, VideoType, Heading, EmbedCode, Description, ImagePath, Deletable, DatetimeInserted, DatetimeUpdated |
| `videos` | Video | id, video_category_id, video_type, title, embed_code, description, photo, status, created_at, updated_at, deleted_at |
| `videos_copy` | Dump | id, video_category_id, video_type, title, embed_code, description, photo, status, created_at, updated_at, deleted_at |
| `voting_info` | Dump | voting_id, voting_question_bn, voting_question_en, voting_description_bn, voting_description_en, voting_yes, voting_no, voting_no_comment, voting_image, deletable, created_at, updated-at |
| `webstories` | Webstory | id, webstory_category_id, title, image, credit_by, status, created_at, updated_at |
| `webstory_categories` | WebstoryCategory | id, name, slug, description, meta_title, meta_keywords, meta_description, featured_image, status, created_at, updated_at, deleted_at |
| `webstory_contents` | WebstoryContent | id, webstory_id, image, caption, description, status, created_at, updated_at |
| `writers` | Writer | id, name, alias, title, description, photo, sorting, status, created_at, updated_at, deleted_at |
| `team_departments` | TeamDepartment (migration) | id, slug, title, sort_order, is_visible, created_at, updated_at |
| `team_members` | TeamMember (migration) | id, team_department_id, name, role, photo, portrait_class_name, sort_order, is_visible, is_leadership, is_digital_lead, fill_portrait, created_at, updated_at |

Dump password evidence: PHP bcrypt $2y$ markers occur in the users INSERT data. No credential values are included here.

## Framework and package routes

Additional registrations in the local router, outside the 181 web and 55 public application entries:

- GET / HEAD `/_debugbar/assets/javascript` — debugbar.assets.js

- GET / HEAD `/_debugbar/assets/stylesheets` — debugbar.assets.css

- DELETE `/_debugbar/cache/{key}/{tags?}` — debugbar.cache.delete

- GET / HEAD `/_debugbar/clockwork/{id}` — debugbar.clockwork

- GET / HEAD `/_debugbar/open` — debugbar.openhandler

- POST `/_debugbar/queries/explain` — debugbar.queries.explain

- GET / HEAD `/sanctum/csrf-cookie` — sanctum.csrf-cookie

- GET / HEAD `/storage/{path}` — storage.local

- PUT `/storage/{path}` — storage.local.upload

- GET / HEAD `/up` — Laravel health check

Review /up for reverse-proxy health checks and /sanctum/csrf-cookie if used by a client. Debugbar registrations are local package tooling. Signed storage routes use Laravel filesystem semantics. Public physical /uploads and /storage/team files have their own URL contracts.
