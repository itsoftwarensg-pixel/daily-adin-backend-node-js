const { spawn, execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const { PNG } = require("pngjs");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const env = { ...process.env },
  dir = ".local/parity";
fs.mkdirSync(dir, { recursive: true });
process.env.PORT = "4127";
process.env.APP_URL = "http://127.0.0.1:4127";
process.env.NEWS_REVALIDATION_URL = "";
const { db } = require("../dist/database");
assert.ok(
  ["localhost", "127.0.0.1"].includes(process.env.DB_HOST) &&
    process.env.NODE_ENV !== "production",
);
db.pool.config.connectionLimit = 1;
db.pool.config.idleTimeout = 600000;
const scroll = {
  id: 9000002,
  type: 2,
  heading: "Parity scroll",
  sorting: 1,
  end_time: "2027-01-01 10:00:00",
  created_by: 9000001,
  created_at: "2026-01-01 10:00:00",
};
env.PARITY_SCROLL = JSON.stringify(scroll);
const password = crypto.randomUUID(),
  email = crypto.randomUUID() + "@example.com";
const hash = execFileSync(
  "php",
  ["-r", "echo password_hash(trim(fgets(STDIN)),PASSWORD_BCRYPT);"],
  { input: password },
).toString();
const user = {
  id: 9000001,
  name: "Parity",
  password: hash,
  email,
  role_id: 1,
  phone: "123",
  status: 1,
  created_at: "2025-01-01 12:00:00",
  updated_at: "2025-01-01 12:00:00",
};
const sizes = [
  [1366, 850],
  [390, 844],
];
let php, browser;
async function first(sql, args = []) {
  return (await db.query(sql, args))[0][0];
}
async function main() {
  await db.query("CREATE TEMPORARY TABLE users AS SELECT * FROM users");
  db.on("connection", () => {
    throw new Error("Test connection lost");
  });
  await db.query("INSERT INTO users SET ?", user);
  const routes = fs
    .readFileSync("MIGRATION_MAP.md", "utf8")
    .split("\n")
    .filter(
      (l) =>
        l.startsWith("| GET / HEAD") &&
        l.split("|")[5]?.includes("admin.") &&
        !/view missing|export-pdf|content-list/.test(l),
    )
    .map((l) => l.split("|")[2].trim().replaceAll("\x60", ""));
  const tables = {
    "bn-content": "bn_contents",
    "bn-scroll": "bn_scrolls",
    category: "bn_categories",
    "sub-category": "bn_sub_categories",
    "special-category": "bn_special_categories",
    division: "bd_divisions",
    district: "bd_districts",
    upazila: "bd_upazilas",
    "manage-position": "bn_manage_special_event",
    "photo-album": "photo_albums",
    "photo-category": "photo_categories",
    video: "videos",
    writer: "writers",
    tag: "tags",
  };
  const ids = { user: user.id, report: user.id };
  for (const [key, t] of Object.entries(tables)) {
    const where =
      t.startsWith("bd_") || key === "manage-position"
        ? "1"
        : "deleted_at IS NULL" +
          (key === "bn-content" ? " AND editable=1" : "");
    ids[key] = (
      await first(
        "SELECT id FROM ?? WHERE " + where + " ORDER BY id DESC LIMIT 1",
        [t],
      )
    )?.id;
  }
  if (!ids["bn-scroll"]) ids["bn-scroll"] = scroll.id;
  php = spawn(
    "php",
    ["-S", "127.0.0.1:8126", path.resolve("tests/admin-reference.php")],
    {
      cwd: "../admin.dailyadin.com/public",
      windowsHide: true,
      env: {
        ...env,
        PARITY_USER: JSON.stringify(user),
        APP_SERVICES_CACHE: "../dailyadinnode/.local/services.php",
        APP_PACKAGES_CACHE: "../dailyadinnode/.local/packages.php",
        DB_HOST: "127.0.0.1",
        CACHE_STORE: "array",
      },
      stdio: ["ignore", "ignore", fs.openSync(dir + "/php.log", "w")],
    },
  );
  require("../dist/server");
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--disable-gpu"],
  });
  const pages = await Promise.all(
    [8126, 4127].map((port) =>
      browser.newPage({
        baseURL: "http://127.0.0.1:" + port,
        viewport: { width: 1366, height: 850 },
      }),
    ),
  );
  const errors = [[], []];
  for (const [i, p] of pages.entries()) {
    p.setDefaultTimeout(9000);
    p.on("pageerror", (e) => errors[i].push(e.message.slice(0, 90)));
    await p.route("**/*", (r) =>
      r.request().url().startsWith("http://127.0.0.1:") ||
      r.request().url().startsWith("https://code.jquery.com/ui/1.12.1/")
        ? r.continue()
        : r.abort(),
    );
  }
  const selected = process.argv.slice(2);
  const results =
    selected.length && fs.existsSync(dir + "/results.json")
      ? JSON.parse(fs.readFileSync(dir + "/results.json", "utf8"))
      : {};
  const edit = "/dashboard/bn-content/{bn_content}/edit";
  routes.sort((a, b) => Number(a === edit) - Number(b === edit));
  for (const route of routes) {
    if (
      route !== "/admin" &&
      selected.length &&
      !selected.some((key) => route.includes(key))
    )
      continue;
    const key = route.split("/")[2],
      url = route.replace(/\{[^}]+\}/g, ids[key]),
      name = route.replace(/[^a-z0-9]/gi, "_");
    if (url === "/dashboard/bn-scroll/9000002/edit") {
      await db.query(
        "CREATE TEMPORARY TABLE bn_scrolls AS SELECT * FROM bn_scrolls WHERE 0",
      );
      await db.query("INSERT INTO bn_scrolls SET ?", scroll);
    }
    if (route === edit)
      await db.query(
        "CREATE TEMPORARY TABLE bn_contents AS SELECT * FROM bn_contents WHERE id=?",
        [ids[key]],
      );
    errors.forEach((e) => (e.length = 0));
    const result = (results[route] = {});
    try {
      const status = await Promise.all(
        pages.map(async (p) => {
          await p.setViewportSize({ width: 1366, height: 850 });
          const r = await p.goto(url, { timeout: 30000 });
          await p.addStyleTag({
            content: ".pace,.pace-progress{display:none!important}",
          });
          await p.evaluate(() => document.fonts.ready);
          return r.status() + " " + new URL(p.url()).pathname;
        }),
      );
      result.status = status;
      if (status.some((s) => s !== "200 " + url)) throw Error(status.join(","));
      await Promise.all(
        pages.map((p) =>
          p.waitForFunction(
            () =>
              !window.jQuery?.active &&
              !document.querySelector(
                '#loadingIndicator:not([style*="display: none"])',
              )?.offsetHeight,
          ),
        ),
      );
      await pages[0].waitForTimeout(620);
      const info = await Promise.all(
        pages.map((p) =>
          p.evaluate(() => ({
            values: Array.from(
              document.querySelectorAll("input,select,textarea"),
            )
              .filter((f) => f.name && f.name !== "_token")
              .map((f) => [f.name, f.value, f.checked]),
            text: document.body.innerText.replace(/\s+/g, ""),
            fields: Array.from(
              document.querySelectorAll("input,select,textarea"),
              (f) => f.name,
            )
              .filter(Boolean)
              .sort(),
            forms: Array.from(document.forms, (f) => [
              f.method,
              new URL(f.action).pathname,
            ]),
          })),
        ),
      );
      for (const field of ["text", "forms", "fields", "values"]) {
        const [a, b] = info.map((v) => JSON.stringify(v[field]));
        result[field] = a === b;
        if (a !== b) {
          let i = 0;
          while (a[i] === b[i]) i++;
          fs.writeFileSync(
            dir + "/" + name + field + ".json",
            JSON.stringify([a.slice(i, i + 125), b.slice(i, i + 125)]),
          );
        }
      }
      for (const [width, height] of sizes) {
        const [a, b] = await Promise.all(
          pages.map(async (p, i) => {
            await p.setViewportSize({ width, height });
            await p.waitForTimeout(110);
            const fullPage = await p.evaluate(
              () => document.body.scrollHeight < 11500,
            );
            const shot = await p.screenshot({
              animations: "disabled",
              fullPage,
              timeout: 14000,
              path: dir + "/" + name + width + "-" + i + ".png",
            });
            return PNG.sync.read(shot);
          }),
        );
        let n = 0,
          min = Infinity,
          max = 0;
        if (a.width === b.width)
          for (let i = 0; i < Math.min(a.data.length, b.data.length); i += 4)
            if (a.data.readUInt32LE(i) !== b.data.readUInt32LE(i)) {
              n++;
              min = Math.min(min, i);
              max = i;
            }
        result[width] =
          a.width !== b.width || a.height !== b.height
            ? [a.width, a.height, b.width, b.height]
            : n
              ? [
                  n,
                  Math.floor(min / 4 / a.width),
                  Math.floor(max / 4 / a.width),
                ]
              : 0;
      }
      result.errors = errors.map((e) => [...e]);
    } catch (e) {
      result.error = e.message.slice(0, 180);
    }
    if (route === edit) await db.query("DROP TEMPORARY TABLE bn_contents");
    if (
      result.error ||
      !result.text ||
      !result.fields ||
      !result.forms ||
      !result.values ||
      result.errors?.[1].length
    )
      process.exitCode = 1;
    fs.writeFileSync(dir + "/results.json", JSON.stringify(results, null, 2));
    console.log(
      route,
      result.error ||
        [
          result.text,
          result.fields,
          result.forms,
          JSON.stringify(result[1366]),
          JSON.stringify(result[390]),
          errors[1].length,
        ].join(" "),
    );
    if (route === "/admin")
      await Promise.all(
        pages.map(async (p) => {
          await p.fill("[name=email]", email);
          await p.fill("[name=password]", password);
          await p.click("button[type=submit]");
          await p.waitForURL("**/dashboard");
        }),
      );
  }

  const endpoints = [
    "get-upazilas?district_id=1",
    "get-subcategories?category_id=1",
    "tag/search?q=a",
    "manage-position/search?term=1",
    "manage-position/search-tag?term=1",
    "bn-content/" + ids["bn-content"] + "/summary",
  ];
  for (const endpoint of endpoints) {
    const [a, b] = await Promise.all(
      pages.map(async (p) => {
        const r = await p.request.get("/dashboard/" + endpoint);
        assert.equal(r.status(), 200);
        return r.json();
      }),
    );
    try {
      assert.deepEqual(a, b);
      console.log("matched", endpoint);
    } catch {
      console.log(
        "difference",
        endpoint,
        JSON.stringify(a).slice(0, 95),
        JSON.stringify(b).slice(0, 95),
      );
      process.exitCode = 1;
    }
  }
  const author = await first(
    "SELECT c.created_by AS id,DATE(c.created_at) AS day FROM bn_contents c JOIN users u ON u.id=c.created_by WHERE c.deleted_at IS NULL AND u.deleted_at IS NULL GROUP BY c.created_by,DATE(c.created_at) ORDER BY COUNT(*) DESC,day DESC,id LIMIT 1",
  );
  for (const endpoint of [
    "report/export-excel",
    "report/export-pdf",
    "report/" + author.id + "/export-pdf",
    "report/" + author.id + "/contents",
  ]) {
    const link =
      "/dashboard/" +
      endpoint +
      "?start_date=" +
      author.day +
      "&end_date=" +
      author.day;
    const responses = await Promise.all(
      pages.map((p) => p.request.get(link, { timeout: 45000 })),
    );
    const files = await Promise.all(responses.map((r) => r.body()));
    console.log(
      endpoint,
      responses.map((r) => r.status()),
      files.map((f) => f.length),
    );
    for (const [i, file] of files.entries()) {
      assert.equal(responses[i].status(), 200);
      if (endpoint.endsWith("contents")) continue;
      const excel = endpoint.endsWith("excel");
      assert.equal(
        file.subarray(0, excel ? 2 : 4).toString(),
        excel ? "PK" : "%PDF",
      );
      fs.writeFileSync(
        dir +
          "/" +
          endpoint.replaceAll("/", "-") +
          "-" +
          i +
          (excel ? ".xlsx" : ".pdf"),
        file,
      );
    }
    if (endpoint.endsWith("contents")) {
      const [a, b] = files.map((f) =>
        f
          .toString()
          .replace(/\s+/g, "")
          .replaceAll("&#39;", "'")
          .replaceAll("&#039;", "'"),
      );
      assert.ok(a === b, "Report partial differs");
    }
  }
  for (const p of pages) {
    const out = await p.request.get("/dashboard/logout", { maxRedirects: 0 });
    assert.equal(out.status(), 302);
    assert.equal(
      (await p.request.get("/dashboard", { maxRedirects: 0 })).status(),
      302,
    );
  }
  console.log("Results available for", Object.keys(results).length, "pages");
}
main()
  .catch((e) => {
    console.error(e.message.slice(0, 450));
    process.exitCode = 1;
  })
  .finally(async () => {
    php?.kill();
    await browser?.close();
    await db.end();
    process.exit(process.exitCode || 0);
  });
