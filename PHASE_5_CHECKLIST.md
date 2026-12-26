# Daily Adin Phase 5 verification

Local comparison on 24 December 2026. The baseline is the sibling Laravel project and the existing adin_bongo_db database. No production host was changed.

## Admin pages

Chrome compared the same local data and a PHP bcrypt fixture account on both servers. The two numeric columns count different pixels in the latest comparison for each viewport, including focused reruns. Zero means matching PNG pixel data. Screenshots cover the full page below 11,500 CSS pixels of document height and the visible viewport on taller pages. The browser allowed the shared jQuery UI CDN and blocked other external resources. Remote thumbnails and other external services need a live-network check.

The form check compares action paths, methods, names, values and checked states, excluding random CSRF values. The text comparison ignores whitespace. A temporary scroll supplied the missing edit record. The article edit check used private table copies so no live lock was taken. The report check waits for AJAX completion. Chrome software rendering resolved small differences at the rounded edges of the editor toolbar.

| Page | Text and forms | 1366 ? 850 | 390 ? 844 |
|---|---|---:|---:|
| /admin | Match | 0 | 0 |
| /dashboard | Match | 0 | 0 |
| /dashboard/bn-content | Match | 0 | 0 |
| /dashboard/bn-content/{bn_content}/edit | Match | 0 | 0 |
| /dashboard/bn-content/{id}/history | Match | 0 | 0 |
| /dashboard/bn-content/create | Match | 0 | 0 |
| /dashboard/bn-content/total-hits | Match | 0 | 0 |
| /dashboard/bn-content/uneditable-list | Match | 0 | 0 |
| /dashboard/bn-scroll | Match | 0 | 0 |
| /dashboard/bn-scroll/{bn_scroll}/edit | Match | 0 | 0 |
| /dashboard/bn-scroll/create | Match | 0 | 0 |
| /dashboard/category | Match | 0 | 0 |
| /dashboard/category/{category}/edit | Match | 0 | 0 |
| /dashboard/category/create | Match | 0 | 0 |
| /dashboard/change-password | Match | 0 | 0 |
| /dashboard/change-photo | Match | 0 | 0 |
| /dashboard/district | Match | 0 | 0 |
| /dashboard/district/{district}/edit | Match | 0 | 0 |
| /dashboard/division | Match | 0 | 0 |
| /dashboard/division/{division}/edit | Match | 0 | 0 |
| /dashboard/edit-profile | Match | 0 | 0 |
| /dashboard/home-video-section | Match | 0 | 0 |
| /dashboard/manage-position | Match | 0 | 0 |
| /dashboard/manage-position/category-combined | Match | 0 | 0 |
| /dashboard/manage-position/lead | Match | 0 | 0 |
| /dashboard/manage-position/scroll | Match | 0 | 0 |
| /dashboard/manage-position/special | Match | 0 | 0 |
| /dashboard/manage-position/special-event | Match | 0 | 0 |
| /dashboard/manage-position/special-event/{id}/edit | Match | 0 | 0 |
| /dashboard/manage-position/special-event/create | Match | 0 | 0 |
| /dashboard/manage-position/trending-tag | Match | 0 | 0 |
| /dashboard/media-file | Match | 0 | 0 |
| /dashboard/media-file/create | Match | 0 | 0 |
| /dashboard/menu | Match | 0 | 0 |
| /dashboard/national-election-2026 | Match | 0 | 0 |
| /dashboard/photo-album | Match | 0 | 0 |
| /dashboard/photo-album/{photo_album}/edit | Match | 0 | 0 |
| /dashboard/photo-album/create | Match | 0 | 0 |
| /dashboard/photo-category | Match | 0 | 0 |
| /dashboard/photo-category/{photo_category}/edit | Match | 0 | 0 |
| /dashboard/photo-category/create | Match | 0 | 0 |
| /dashboard/profile | Match | 0 | 0 |
| /dashboard/ramadan-time | Match | 0 | 0 |
| /dashboard/report | Match | 0 | 0 |
| /dashboard/report/{user} | Match | 0 | 0 |
| /dashboard/special-category | Match | 0 | 0 |
| /dashboard/special-category/{special_category}/edit | Match | 0 | 0 |
| /dashboard/special-category/create | Match | 0 | 0 |
| /dashboard/star-program | Match | 0 | 0 |
| /dashboard/sub-category | Match | 0 | 0 |
| /dashboard/sub-category/{sub_category}/edit | Match | 0 | 0 |
| /dashboard/sub-category/create | Match | 0 | 0 |
| /dashboard/tag | Match | 0 | 0 |
| /dashboard/tag/{tag}/edit | Match | 0 | 0 |
| /dashboard/tag/create | Match | 0 | 0 |
| /dashboard/team | Match | 0 | 0 |
| /dashboard/upazila | Match | 0 | 0 |
| /dashboard/upazila/{upazila}/edit | Match | 0 | 0 |
| /dashboard/upazila/create | Match | 0 | 0 |
| /dashboard/user | Match | 0 | 0 |
| /dashboard/user/{user}/edit | Match | 0 | 0 |
| /dashboard/user/create | Match | 0 | 0 |
| /dashboard/video | Match | 0 | 0 |
| /dashboard/video/{video}/edit | Match | 0 | 0 |
| /dashboard/video/create | Match | 0 | 0 |
| /dashboard/writer | Match | 0 | 0 |
| /dashboard/writer/{writer}/edit | Match | 0 | 0 |
| /dashboard/writer/create | Match | 0 | 0 |

## Other admin checks

- Role IDs 1 through 6 passed the Node sidebar checks for Team, users, writers and tags, plus 11 direct URL checks per role. A missing CSRF token returned 419 and the sixth login request within a minute returned 429. The browser session cookie used HttpOnly.

- Both apps accepted the same temporary PHP bcrypt login. Logout redirected both sessions and the next dashboard request required login.
- Six JSON responses matched for dependent subcategories, upazilas, tag lookup, position article and tag searches, and article history summary. The report content fragment matched after whitespace and apostrophe normalization.
- The sampled Excel workbooks contained the same 17 rows and five columns, including headers. Both summary and author PDFs opened as single A4 pages with matching link destinations. Chrome and mPDF embed fonts and paginate differently. PDF pixel equivalence was not verified.
- The Node workflow suite exercised editorial forms, CKEditor upload, article locks, publish permissions, history, categories, scrolls, menus, locations, users, restore, profile and password, media, galleries, videos, writers, tags, Team, placements, election and Ramadan. These checks use private temporary tables and upload folders. They are not an exhaustive comparison of every possible input or write against Laravel.
- The existing Next.js dev server rendered matching sample headlines or titles on home, national, article detail, video and photo pages with the Node BASE_URL. The check read the server-rendered HTML.

## Public API

All 117 cases matched, including a successful example for each of the 55 distinct Laravel routes. The suite compares the HTTP status and parsed response data, including types, missing fields, array order, pagination, includes and selected error paths. It also checks Node JSON content types and empty 204 responses. The view and share tests use temporary tables. See tests/api.cjs for the request matrix.

| Method and route | Result |
|---|---|
| GET `/api/v1/archive` | Match |
| GET `/api/v1/breaking-news` | Match |
| GET `/api/v1/categories` | Match |
| GET `/api/v1/categories/slug/{slug}` | Match |
| GET `/api/v1/categories/slug/{slug}/subcategories` | Match |
| GET `/api/v1/categories/{id}` | Match |
| GET `/api/v1/categories/{id}/subcategories` | Match |
| GET `/api/v1/content-search` | Match |
| GET `/api/v1/contents` | Match |
| GET `/api/v1/contents/latest-popular` | Match |
| GET `/api/v1/contents/{id}` | Match |
| POST `/api/v1/contents/{id}/share` | Match |
| POST `/api/v1/contents/{id}/view` | Match |
| GET `/api/v1/datetime-bn` | Match |
| GET `/api/v1/districts` | Match |
| GET `/api/v1/districts/slug/{slug}` | Match |
| GET `/api/v1/districts/slug/{slug}/upazilas` | Match |
| GET `/api/v1/districts/{id}` | Match |
| GET `/api/v1/districts/{id}/upazilas` | Match |
| GET `/api/v1/divisions` | Match |
| GET `/api/v1/divisions/slug/{slug}` | Match |
| GET `/api/v1/divisions/slug/{slug}/districts` | Match |
| GET `/api/v1/divisions/{id}` | Match |
| GET `/api/v1/divisions/{id}/districts` | Match |
| GET `/api/v1/election` | Match |
| GET `/api/v1/health` | Match |
| GET `/api/v1/home` | Match |
| GET `/api/v1/menu` | Match |
| GET `/api/v1/photos` | Match |
| GET `/api/v1/photos/category/{id}` | Match |
| GET `/api/v1/photos/{id}` | Match |
| GET `/api/v1/ramadan` | Match |
| GET `/api/v1/sitemaps` | Match |
| GET `/api/v1/sitemaps/categories` | Match |
| GET `/api/v1/sitemaps/category/{slug}` | Match |
| GET `/api/v1/sitemaps/news` | Match |
| GET `/api/v1/sitemaps/photos` | Match |
| GET `/api/v1/sitemaps/sub-categories` | Match |
| GET `/api/v1/sitemaps/topics` | Match |
| GET `/api/v1/sitemaps/videos` | Match |
| GET `/api/v1/subcategories/slug/{catSlug}/{subSlug}` | Match |
| GET `/api/v1/subcategories/slug/{slug}` | Match |
| GET `/api/v1/subcategories/{id}` | Match |
| GET `/api/v1/tags` | Match |
| GET `/api/v1/tags/slug/{slug}` | Match |
| GET `/api/v1/tags/{id}` | Match |
| GET `/api/v1/team` | Match |
| GET `/api/v1/upazilas/slug/{districtSlug}/{upazilaSlug}` | Match |
| GET `/api/v1/upazilas/slug/{slug}` | Match |
| GET `/api/v1/upazilas/{id}` | Match |
| GET `/api/v1/videos` | Match |
| GET `/api/v1/videos/{id}` | Match |
| GET `/api/v1/writers` | Match |
| GET `/api/v1/writers/slug/{slug}` | Match |
| GET `/api/v1/writers/{id}` | Match |

## Laravel exceptions and boundaries

The following registered routes lack an active Laravel method or template. They are excluded from the 68 comparable screens. The category position links use the combined editor. The user password link opens user edit. The other incomplete handlers have no working Laravel feature to compare. Empty article and album DELETE handlers leave records in place, as in Laravel.

- GET / HEAD   `/dashboard/home-video-section/create`
- GET / HEAD   `/dashboard/home-video-section/{home_video_section}`
- DELETE   `/dashboard/home-video-section/{home_video_section}`
- GET / HEAD   `/dashboard/manage-position/category-home`
- GET / HEAD   `/dashboard/manage-position/category-inner`
- GET / HEAD   `/dashboard/manage-position/create`
- PUT / PATCH   `/dashboard/manage-position/{manage_position}`
- DELETE   `/dashboard/manage-position/{manage_position}`
- GET / HEAD   `/dashboard/manage-position/{manage_position}/edit`
- GET / HEAD   `/dashboard/star-program/create`
- GET / HEAD   `/dashboard/star-program/{star_program}`
- PUT / PATCH   `/dashboard/star-program/{star_program}`
- DELETE   `/dashboard/star-program/{star_program}`
- GET / HEAD   `/dashboard/star-program/{star_program}/edit`
- POST   `/dashboard/tag-store`
- GET / HEAD   `/dashboard/user/{user}/change-password`

The separate ePaper app and commented poll and webstory routes were outside the active main application. The two Team tables described as absent in the original audit were supplied in Phase 3 through the existing Laravel migration.

## Before production cutover

Local follow-up on 26 December 2026

- [x] All 11 active accounts use a supported bcrypt format. No existing password was obtained or tested.
- [x] A 46-article author report produced two A4 pages with the same ordered links and 30/16 article split. Chrome and mPDF still differ slightly in typography. The summary workbook matched in all 85 cells, including ties in the daily article counts.
- [x] Local production-mode tests verified Secure, HttpOnly and SameSite cookies, admin/API host isolation, guest redirects, cache revision changes and notification delivery to a loopback receiver. The Next.js revalidation route returned 204 with a temporary shared secret.

- [ ] Sign in with an existing staff account through the intended HTTPS admin host. No staff password was requested or reset.
- [ ] Confirm proxy routing, HTTPS cookies, CDN assets, shared upload permissions and frontend notification delivery in the deployment environment.
- [ ] Verify a representative multi-page Bangla PDF on the production Chrome installation.
- [ ] Approve cutover separately and retain the Laravel upstream for rollback.
