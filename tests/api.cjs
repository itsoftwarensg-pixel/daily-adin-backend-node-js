// Local integration checks against the sibling Laravel HTTP kernel.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const express = require("express");
const phpEnv = { ...process.env };
const { db } = require("../dist/database");
const { api } = require("../dist/api");
const { mkdirSync } = require("node:fs");
const { once } = require("node:events");
assert.ok(["127.0.0.1", "localhost"].includes(process.env.DB_HOST));
assert.notEqual(process.env.NODE_ENV, "production");
db.pool.config.connectionLimit = 1;
const app = express();
app.use("/api/v1", api);
async function first(sql) {
  return (await db.query(sql))[0][0];
}
async function cases() {
  const paths = [
    "health",
    "team",
    "datetime-bn",
    "breaking-news",
    "menu",
    "election",
    "ramadan",
  ];
  const lookups = {
    categories: "bn_categories",
    subcategories: "bn_sub_categories",
    divisions: "bd_divisions",
    districts: "bd_districts",
    upazilas: "bd_upazilas",
    tags: "tags",
    writers: "writers",
  };
  const opts = [
    "subcategories,contents,position_contents",
    "category,contents",
    "districts,contents",
    "division,upazilas,contents",
    "district,division,contents",
    "contents",
    "contents",
  ];
  const children = ["subcategories", null, "districts", "upazilas"];
  let cat;
  for (const [i, [name, table]] of Object.entries(lookups).entries()) {
    const active = [2, 3, 4].includes(i)
      ? ""
      : " AND status=1" + (i === 5 ? "" : " AND deleted_at IS NULL");
    const row = await first(
      "SELECT * FROM " +
        table +
        " WHERE alias REGEXP '^[a-z-]+$'" +
        active +
        (i === 1
          ? " AND category_id IN (SELECT id FROM bn_categories WHERE status=1 AND deleted_at IS NULL)"
          : "") +
        " ORDER BY id LIMIT 1",
    );
    assert.ok(row, table);
    if (!i) cat = row.alias;
    if (i !== 1 && i !== 4) paths.push(name);
    const id = name + "/" + row.id,
      alias = name + "/slug/" + row.alias;
    paths.push(id, alias + "?include=" + opts[i]);
    if (children[i])
      paths.push(
        id + "/" + children[i],
        alias + "/" + children[i] + "?include=contents",
      );
    if (i === 1 || i === 4) {
      const parent = await first(
        i === 1
          ? "SELECT alias FROM bn_categories WHERE id=" +
              Number(row.category_id)
          : "SELECT alias FROM bd_districts WHERE id=" +
              Number(row.district_id),
      );
      paths.push(
        name +
          "/slug/" +
          parent.alias +
          "/" +
          row.alias +
          "?include=" +
          opts[i],
      );
    }
    paths.push(
      "contents?for=" +
        [
          "category",
          "subcategory",
          "division",
          "district",
          "upazila",
          "tag",
          "writer",
        ][i] +
        "&id=" +
        row.id,
    );
  }
  const news = await first(
    "SELECT id,heading,created_at FROM bn_contents WHERE show_content=1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
  );
  const album = await first(
    "SELECT id,photo_category_id FROM photo_albums WHERE status=1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1",
  );
  const video = await first(
    "SELECT id FROM videos WHERE status=1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 1",
  );
  const content = "contents/" + news.id;
  const chunks = [
    "eid-collection,lead,scroll,trending_tag,special,recent,popular,national,politics,home_video,star_program,opinion",
    "sports,country,entertainment,lifestyle,international,business,photo,video,tourism,campus,leisfita",
  ];
  for (const chunk of [...chunks, chunks.join(",")])
    paths.push("home?include=" + chunk);
  for (const table of ["tags", "writers"]) {
    const { alias } = await first(
      "SELECT alias FROM " +
        table +
        " WHERE status=1 AND alias IS NOT NULL AND alias<>'' AND alias NOT LIKE '%/%' AND deleted_at IS NULL ORDER BY (LENGTH(alias)>CHAR_LENGTH(alias)) DESC,id DESC LIMIT 1",
    );
    paths.push(
      table + "/slug/" + encodeURIComponent(alias) + "?include=contents,writer",
    );
  }
  const [samples] = await db.query(
    "SELECT id FROM bn_contents WHERE show_content=1 AND deleted_at IS NULL ORDER BY id DESC LIMIT 16",
  );
  for (const r of samples)
    paths.push("contents/" + r.id + "?count_view=0&include=category,next_ids");
  paths.push(
    "photos/category/" + album.photo_category_id + "?page=9&limit=1",
    "photos/category/" + album.photo_category_id + "?page=30&limit=1",
    "home?include=1,2,3,4,5,6,7,8,9,10",
    "home?include=unexpected",
    "contents?limit=999&include=writer",
    "contents?for=category&slug=not-found",
    "contents?page=999999",
    "archive?keyword=" + encodeURIComponent(news.heading.slice(0, 4)),
    "categories/slug/national?include=subcategories,contents,position_contents",
    "contents/latest-popular?include=popular",
    "tags?limit=1&page=90000",
    "videos?limit=3&page=3",
    "categories/abc",
    "districts/slug/not-found/upazilas",
  );
  paths.push(
    "categories?include=subcategories",
    "tags?search=a&limit=3",
    "writers?page=2&limit=8",
    "contents",
    "contents?limit=12&page=2&include=writer,tags",
    "contents?for=category&slug=" + cat,
    "contents/latest-popular",
    "contents/latest-popular?include=latest",
    content + "?count_view=0&include=category,writer,next_ids",
    "archive",
    "archive?date_start=" + news.created_at.slice(0, 10),
    "content-search",
    "content-search?heading=" + encodeURIComponent(news.heading.slice(0, 6)),
    "home",
    "home?include=lead,scroll,scroll_pos,trending_tag,special,special_event,recent,popular,opinion,photo,video,home_video,star_program,national," +
      cat,
    "photos",
    "photos/" + album.id,
    "photos/category/" + album.photo_category_id + "?limit=2",
    "videos",
    "videos/" + video.id,
    "videos?category_id=2",
    "videos?category_id=999",
    "categories/99999999",
    "categories/slug/not-found/subcategories",
    "divisions/99999999/districts",
    "contents/99999999?count_view=0",
    "sitemaps",
    "sitemaps/news",
    "sitemaps/categories",
    "sitemaps/sub-categories",
    "sitemaps/topics",
    "sitemaps/videos",
    "sitemaps/photos",
    "sitemaps/category/" + cat,
    "sitemaps/category/not-found",
  );
  paths.push(
    "POST " + content + "/view",
    "POST " + content + "/share",
    "POST " + content + "/share",
    content,
    "POST contents/99999999/view",
    "POST contents/99999999/share",
  );
  return { paths, id: news.id };
}
async function isolate(id) {
  const conn = await db.getConnection();
  try {
    const [[row]] = await conn.query("SELECT * FROM bn_contents WHERE id=?", [
      id,
    ]);
    for (const table of ["bn_contents", "bn_total_hits"]) {
      const [[ddl]] = await conn.query("SHOW CREATE TABLE ??", [table]);
      const sql = ddl["Create Table"]
        .replace("CREATE TABLE", "CREATE TEMPORARY TABLE")
        .replace(/,\n +CONSTRAINT .*?(?=,?\n)/g, "");
      assert.match(sql, /^CREATE TEMPORARY TABLE/);
      await conn.query(sql);
    }
    await conn.query("INSERT INTO bn_contents SET ?", row);
  } finally {
    conn.release();
  }
}
function differences(a, b, key = "", out = []) {
  if (a === b || out.length >= 5) return out;
  if (
    a &&
    b &&
    typeof a === "object" &&
    typeof b === "object" &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    if (Array.isArray(a) && a.length !== b.length)
      out.push(key + ".length " + a.length + "/" + b.length);
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
      differences(a[k], b[k], key + "." + k, out);
  } else {
    let i = 0;
    if (typeof a === "string" && typeof b === "string")
      while (a[i] === b[i] && i < a.length) i++;
    const show = (v) => typeof v + ":" + String(v).slice(i, i + 38);
    out.push(key + " " + show(a) + " <> " + show(b));
  }
  return out;
}
async function main() {
  mkdirSync(".local", { recursive: true });
  const { paths, id } = await cases();
  const raw = execFileSync("php", ["tests/reference.php"], {
    env: phpEnv,
    input: JSON.stringify(paths),
    maxBuffer: 64000000,
    encoding: "utf8",
  });
  const expected = raw
    .trim()
    .split(/\r?\n/)
    .map((s) => JSON.parse(s));
  assert.equal(expected.length, paths.length);
  const covered = new Set();
  for (const result of expected) {
    const route = result.pop();
    if (result[0] < 300) covered.add(route);
  }
  console.log(covered.size, "distinct successful Laravel routes");
  assert.equal(covered.size, 55);
  const server = app.listen(4124, "127.0.0.1");
  await once(server, "listening");
  let failures = 0,
    isolated = false;
  try {
    for (const [i, path] of paths.entries()) {
      const post = path.startsWith("POST ");
      if (post && !isolated) {
        await isolate(id);
        isolated = true;
      }
      const r = await fetch(
        "http://127.0.0.1:4124/api/v1/" + path.replace(/^POST /, ""),
        { method: post ? "POST" : "GET" },
      );
      if (r.status === 204) assert.equal(await r.text(), "");
      else assert.match(r.headers.get("content-type"), /^application\/json/);
      const actual = [r.status, r.status === 204 ? null : await r.json()];
      const diff = differences(expected[i], actual);
      if (diff.length || r.status >= 500) {
        console.log(path.slice(0, 65), diff.slice(0, 3));
        failures++;
      }
    }
    assert.equal(
      (await first("SELECT total_hits FROM bn_total_hits LIMIT 1")).total_hits,
      2,
    );
    console.log(paths.length - failures, "of", paths.length, "matched");
    assert.equal(failures, 0);
  } finally {
    server.close();
  }
}
main()
  .catch((e) => {
    console.error(
      e.status,
      e.stdout?.slice(-550),
      e.message.slice(0, 240),
      e.stack?.split("\n").slice(-3),
    );
    process.exitCode = 1;
  })
  .finally(() => db.end());
