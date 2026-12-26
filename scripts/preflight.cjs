require("dotenv/config");
const { access, stat, mkdir } = require("node:fs/promises");
const { constants } = require("node:fs");
const { db, required } = require("../dist/database");
const prod = process.env.NODE_ENV === "production";
async function check() {
  if (Number(process.versions.node.split(".")[0]) < 24)
    throw Error("Use Node.js 24 or newer");
  for (const key of ["PORT", "SESSION_LIFETIME"])
    if (!/^[1-9]\d*$/.test(required(key))) throw Error("Invalid " + key);
  if (Number(process.env.PORT) > 65535) throw Error("Invalid PORT");
  if (Buffer.byteLength(required("SESSION_SECRET")) < 32)
    throw Error("Use a long random session secret");
  if (
    !required("PROTECTED_EMAILS")
      .split(",")
      .every((s) => s.trim().includes("@"))
  )
    throw Error("Check PROTECTED_EMAILS");
  for (const key of [
    "APP_URL",
    "FRONTEND_URL",
    "CDN_URL",
    "NEWS_REVALIDATION_URL",
  ]) {
    if (!process.env[key] && !["APP_URL", "FRONTEND_URL"].includes(key))
      continue;
    const url = new URL(required(key));
    if (prod && url.protocol !== "https:")
      throw Error("HTTPS required for " + key);
  }
  if (prod && !/^[a-z0-9.-]+$/.test(required("ALLOWED_API_DOMAIN")))
    throw Error("Check ALLOWED_API_DOMAIN");
  if (
    !!process.env.NEWS_REVALIDATION_URL !==
    !!process.env.NEWS_REVALIDATION_SECRET
  )
    throw Error("Configure both NEWS_REVALIDATION variables");
  if (!process.env.NEWS_REVALIDATION_URL)
    console.log("Frontend notifications disabled in .env");
  await mkdir(".local/sessions", { recursive: true });
  for (const p of [
    ".local/sessions",
    required("UPLOAD_ROOT"),
    required("TEAM_ROOT"),
  ]) {
    let dir = p;
    if (p === process.env.TEAM_ROOT && !prod) {
      const path = require("node:path");
      while (!(await stat(dir).catch(() => null))) {
        const parent = path.dirname(dir);
        if (parent === dir) throw Error("Check TEAM_ROOT");
        dir = parent;
      }
      if (dir !== p)
        console.log("Team directory will be created on first upload");
    }
    if (!(await stat(dir)).isDirectory())
      throw Error("Invalid directory " + dir);
    await access(dir, constants.W_OK | constants.R_OK);
  }
  await access(required("CHROME_PATH"), constants.X_OK);
  for (const file of [
    "public/fonts/SolaimanLipi.ttf",
    "views/layout.ejs",
    "public/adminAssets",
    "dist/server.js",
  ])
    await access(file);
  const [accounts] = await db.query(
    "SELECT COUNT(*) AS n, SUM(password LIKE '$2y$%' OR password LIKE '$2b$%' OR password LIKE '$2a$%') AS supported FROM users WHERE status=1 AND deleted_at IS NULL",
  );
  if (!accounts[0].n || accounts[0].n != accounts[0].supported)
    throw Error("Check active account password formats");
  for (const table of "roles bn_contents bn_total_hits bn_content_histories bn_content_tag tags writers bd_divisions bd_districts bd_upazilas bn_categories bn_sub_categories bn_special_categories bn_scrolls team_departments team_members menus media_files bn_manage_positions bn_manage_special_event elections ramadan_times photo_categories photos photo_albums videos home_video_sections star_programs cache".split(
    " ",
  ))
    await db.query("SELECT 1 FROM ?? LIMIT 0", [table]);
  console.log(
    "Passed configuration, asset, directory, database and active bcrypt format checks",
  );
}
check()
  .catch((e) => {
    console.error(e.code || e.message);
    process.exitCode = 1;
  })
  .finally(() => db.end());
