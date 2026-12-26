process.env.TEAM_ROOT = ".local/fixture-team";
process.env.PORT = "4123";
process.env.APP_URL = "http://127.0.0.1:4123";
process.env.UPLOAD_ROOT = ".local/test-uploads";
process.env.NEWS_REVALIDATION_URL = "";
const { db } = require("../dist/database");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
assert.ok(
  ["localhost", "127.0.0.1"].includes(process.env.DB_HOST) &&
    process.env.NODE_ENV !== "production",
);
db.pool.config.connectionLimit = 1;
db.pool.config.maxIdle = 1;
db.pool.config.idleTimeout = 180000;
(async () => {
  const conn = await db.getConnection();
  db.on("connection", () => {
    throw new Error("Test connection lost");
  });
  for (const t of "team_members team_departments photo_categories photo_albums photos writers videos star_programs home_video_sections elections ramadan_times media_files bn_manage_special_event users bn_contents bn_categories bn_sub_categories bn_special_categories bn_scrolls bd_divisions bd_districts bd_upazilas bn_content_histories bn_content_tag bn_manage_positions tags menus cache".split(
    " ",
  )) {
    const empty = [
      "users",
      "cache",
      "bn_content_histories",
      "bn_content_tag",
    ].includes(t);
    const [items] = empty
      ? [[]]
      : await conn.query(
          "SELECT * FROM ?? " +
            (t === "bn_contents"
              ? "ORDER BY id DESC LIMIT 12"
              : ["tags", "media_files"].includes(t)
                ? "LIMIT 10"
                : ""),
          [t],
        );
    const [[ddl]] = await conn.query("SHOW CREATE TABLE ??", [t]);
    assert.match(ddl["Create Table"], /^CREATE TABLE/);
    await conn.query(
      ddl["Create Table"]
        .replace("CREATE TABLE", "CREATE TEMPORARY TABLE")
        .replace(/,\n +CONSTRAINT .*?(?=,?\n)/g, ""),
    );
    if (items.length)
      await conn.query("INSERT INTO ?? VALUES ?", [
        t,
        items.map((r) => Object.values(r)),
      ]);
  }
  const password = crypto.randomUUID();
  await conn.query(
    "INSERT INTO users(name,email,role_id,phone,password,status,created_at) VALUES('Fixture','check@example.com',1,'123',?,1,NOW())",
    [await require("bcryptjs").hash(password, 5)],
  );
  conn.release();
  require("../dist/server");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ baseURL: process.env.APP_URL });
    page.on("pageerror", (err) =>
      console.log("JS", page.url(), err.message.slice(0, 100)),
    );

    await page.goto("/admin");
    await page.fill("[name=email]", "check@example.com");
    await page.fill("[name=password]", password);
    await page.click("button");
    await page.waitForURL("**/dashboard");
    const base = "/dashboard/";
    let failures = 0;
    if (process.argv[2] === "editorial") {
      async function visit(route) {
        const response = await page.goto(base + route, {
          waitUntil: "domcontentloaded",
        });
        if (response.status() != 200 || !page.url().endsWith(route)) {
          console.log("FAIL", route, response.status(), page.url());
          failures++;
        }
      }
      for (const [slug, table] of Object.entries({
        category: "bn_categories",
        "sub-category": "bn_sub_categories",
        "special-category": "bn_special_categories",
        division: "bd_divisions",
        district: "bd_districts",
        upazila: "bd_upazilas",
        "bn-scroll": "bn_scrolls",
        "bn-content": "bn_contents",
      })) {
        await visit(slug);
        if (!["division", "district"].includes(slug))
          await visit(slug + "/create");
        const [[row]] = await db.query(
          "SELECT id FROM ?? " +
            (table.startsWith("bd_") ? "" : "WHERE deleted_at IS NULL") +
            " LIMIT 1",
          [table],
        );
        if (row) await visit(slug + "/" + row.id + "/edit");
      }
      await visit("bn-scroll/create");
      await visit("menu");
      await visit("bn-content/uneditable-list");
      await visit("bn-content/create");
      const token = await page
        .locator("input[name=_token]")
        .first()
        .inputValue();
      async function post(path, form = {}, code = 302) {
        const r = await page.request.post(base + path, {
          multipart: { _token: token, ...form },
          maxRedirects: 0,
        });
        console.log(path, r.status(), r.headers().location || "");
        assert.equal(r.status(), code);
        return r;
      }
      const upload = {
        name: "fixture.png",
        mimeType: "image/png",
        buffer: require("fs").readFileSync("public/adminAssets/no_image.png"),
      };
      const image = await post(
        "bn-content/cke-upload",
        { upload, responseType: "json" },
        200,
      );
      assert.equal((await image.json()).uploaded, 1);
      await post("bn-content", { heading: "invalid" });
      await visit("bn-content/create");
      await page.waitForSelector(".cke", { timeout: 5000 });
      console.log("editor initialized");
      const [[writer]] = await db.query(
        "SELECT id FROM writers WHERE deleted_at IS NULL LIMIT 1",
      );
      const [[tag]] = await db.query("SELECT id FROM tags LIMIT 1");
      const record = {
        name: "Phase2",
        alias: "phase2",
        sorting: "5",
        status: "1",
      };
      await post("category", record);
      const [[cat]] = await db.query(
        "SELECT id FROM bn_categories WHERE alias='phase2'",
      );
      await post("category/" + cat.id, {
        ...record,
        _method: "PUT",
        name: "Revised",
      });
      await post("sub-category", { ...record, category_id: String(cat.id) });
      await post("special-category", record);
      await post("bn-scroll", { type: "2", heading: "Test" });
      const [[scroll]] = await db.query(
        "SELECT id FROM bn_scrolls ORDER BY id DESC",
      );
      await visit("bn-scroll");
      await visit("bn-scroll/" + scroll.id + "/edit");
      await post("bn-scroll/" + scroll.id, {
        _method: "PUT",
        type: "1",
        heading: "Revised",
      });
      await post("bn-scroll/" + scroll.id, { _method: "DELETE" });
      await post("menu-save", { menuItems: "[]" });
      const [[district]] = await db.query(
        "SELECT id FROM bd_districts LIMIT 1",
      );
      await post("upazila", {
        name: "Place",
        name_bn: "Place",
        alias: "test",
        district_id: String(district.id),
      });
      const data = {
        bg_image_path: upload,
        sub_category_id: "1",
        heading: "Article",
        category_id: String(cat.id),
        writer_id: String(writer.id),
        content_details: "<p onclick='test()'>Test</p>",
        show_content: "1",
        category_home_position: "2",
        category_inner_position: "2",
        special_category_position: "1",
        tags: String(tag.id),
      };
      await post("bn-content", data);
      const [[article]] = await db.query(
        "SELECT * FROM bn_contents WHERE heading='Article'",
      );
      assert.equal(article.content_details, "<p>Test</p>");
      const slug = "bn-content/" + article.id;
      await visit(slug + "/edit");
      await db.query("UPDATE bn_contents SET editing_by_id=99999 WHERE id=?", [
        article.id,
      ]);
      await post(slug, { ...data, _method: "PUT", heading: "blocked" });
      assert.equal(
        (
          await db.query("SELECT heading FROM bn_contents WHERE id=?", [
            article.id,
          ])
        )[0][0].heading,
        "Article",
      );
      await post(slug + "/cancel");
      await visit(slug + "/edit");
      await post(slug, {
        ...data,
        _method: "PUT",
        heading: "Edited",
        tags: "",
      });
      await post(slug + "/toggle-status", {}, 200);
      await visit(slug + "/history");
      const summary = await page.request.get(base + slug + "/summary");
      assert.equal((await summary.json()).histories.length, 3);
      await post(slug, { _method: "DELETE" }, 200);
      await post("division", {}, 403);
      await post("category/" + cat.id, { _method: "DELETE" });
      assert.ok(
        (
          await db.query("SELECT deleted_at FROM bn_categories WHERE id=?", [
            cat.id,
          ])
        )[0][0].deleted_at,
      );
      console.log("temp assertions passed");
      await db.query("UPDATE users SET role_id=3");
      await post(slug + "/toggle-status");
      assert.equal(
        (
          await page.request.get(base + "category", { maxRedirects: 0 })
        ).status(),
        302,
      );
      assert.equal(failures, 0);
      const [[before]] = await db.query(
        "SELECT show_content FROM bn_contents WHERE id=?",
        [article.id],
      );
      assert.equal(before.show_content, 2);
      await post("bn-content", {
        ...data,
        heading: "Reporter",
        category_id: "1",
        show_content: "1",
      });
      const [[reporter]] = await db.query(
        "SELECT show_content FROM bn_contents WHERE heading='Reporter' ORDER BY id DESC LIMIT 1",
      );
      assert.equal(reporter.show_content, 2);
      for (const slug of ["division", "district", "upazila"]) {
        const table = "bd_" + slug + "s";
        const [[place]] = await db.query("SELECT * FROM ?? LIMIT 1", [table]);
        await post(slug + "/" + place.id, {
          _method: "PUT",
          name: place.name,
          name_bn: place.name_bn || "Place",
          alias: place.alias || "place",
          meta_title: "Fixture",
        });
        assert.equal(
          (
            await db.query("SELECT meta_title FROM ?? WHERE id=?", [
              table,
              place.id,
            ])
          )[0][0].meta_title,
          "Fixture",
        );
      }
      console.log("passed");
    } else {
      async function visit(route) {
        const response = await page.goto(base + route, {
          waitUntil: "domcontentloaded",
        });
        if (response.status() != 200 || !page.url().endsWith(route)) {
          console.log("FAIL", route, response.status(), page.url());
          failures++;
        }
      }
      const [[me]] = await db.query("SELECT id FROM users LIMIT 1");
      const [[ev]] = await db.query(
        "SELECT id FROM bn_manage_special_event LIMIT 1",
      );
      for (const slug of [
        "user",
        "profile",
        "edit-profile",
        "change-photo",
        "change-password",
        "team",
        "national-election-2026",
        "ramadan-time",
        "home-video-section",
        "star-program",
        "media-file",
        "media-file/create",
        "report",
        "report/" + me.id,
        "bn-content/total-hits",
        "bn-content/total-hits?days=7",
        "manage-position",
        "manage-position/lead",
        "manage-position/special",
        "manage-position/category-combined",
        "manage-position/trending-tag",
        "manage-position/scroll",
        "manage-position/special-event",
        "manage-position/special-event/create",
        "manage-position/special-event/" + ev.id + "/edit",
      ])
        await visit(slug);
      for (const [slug, table] of Object.entries({
        user: "users",
        writer: "writers",
        tag: "tags",
        "photo-category": "photo_categories",
        "photo-album": "photo_albums",
        video: "videos",
      })) {
        await visit(slug);
        await visit(slug + "/create");
        const [[row]] = await db.query(
          "SELECT id FROM ?? WHERE deleted_at IS NULL LIMIT 1",
          [table],
        );
        if (row) await visit(slug + "/" + row.id + "/edit");
      }
      await visit("user/create");
      const token = await page
        .locator("input[name=_token]")
        .first()
        .inputValue();
      async function post(path, form = {}, code = 302) {
        const r = await page.request.post(base + path, {
          multipart: { _token: token, ...form },
          maxRedirects: 0,
        });
        console.log(path, r.status(), r.headers().location || "");
        assert.equal(r.status(), code);
        return r;
      }
      const upload = {
        name: "fixture.png",
        mimeType: "image/png",
        buffer: require("fs").readFileSync("public/adminAssets/no_image.png"),
      };
      for (const path of [
        "report/export-excel",
        "report/export-pdf",
        "report/" + me.id + "/export-pdf",
        "report/" + me.id + "/contents",
        "manage-position/search?term=1",
        "manage-position/search-tag?term=1",
      ]) {
        const r = await page.request.get(base + path, { timeout: 45000 });
        const buf = await r.body();
        console.log(
          path,
          r.status(),
          buf.length,
          buf.subarray(0, 4).toString("hex"),
        );
        assert.equal(r.status(), 200);
        if (path.endsWith("pdf"))
          assert.equal(buf.subarray(0, 4).toString(), "%PDF");
        if (path.endsWith("excel"))
          assert.equal(buf.subarray(0, 2).toString(), "PK");
      }
      const email = "editor@example.com";
      const user = {
        name: "Test",
        password,
        password_confirmation: password,
        email,
        role_id: "2",
        phone: "12345",
      };
      await post("user", user);
      const [[test]] = await db.query("SELECT * FROM users WHERE email=?", [
        email,
      ]);
      assert.ok(await require("bcryptjs").compare(password, test.password));
      await post("user/" + test.id, {
        ...user,
        status: "1",
        password: "",
        _method: "PUT",
      });
      await post("user/" + test.id, { _method: "DELETE" });
      await post("user/" + test.id + "/restore");
      await post("edit-profile", { name: "Tester", phone: "123" });
      await post("change-photo", { photo: upload });
      await post("writer", { name: "Test", alias: "test", photo: upload });
      await post("tag", { name: "Testq1", alias: "test", status: "1" });
      await post("photo-category", { name: "Testing", slug: "testing" });
      const [[cat]] = await db.query(
        "SELECT id FROM photo_categories WHERE slug='testing'",
      );
      const album = {
        name: "Test Album",
        photo_category_id: String(cat.id),
        status: "1",
        image: upload,
        "contents[0][caption]": "Test",
        "contents[0][image]": upload,
      };
      await post("photo-album", album);
      const [[photo]] = await db.query(
        "SELECT * FROM photos ORDER BY id DESC LIMIT 1",
      );
      await post("photo-album/" + photo.photo_album_id, {
        ...album,
        _method: "PUT",
        "contents[0][id]": String(photo.id),
      });
      await post("video", {
        youtube_url: "https://youtu.be/abcdefghijk",
        title: "Test",
        video_category_id: "1",
      });
      await post("media-file", { file: upload });
      await post("home-video-section", {
        heading: "Test",
        embed_code: "test",
        type: "2",
        is_live: "2",
        status: "1",
      });
      await post("star-program", {
        identity: "Test",
        status: "1",
        photo: upload,
      });
      await post("team/departments", {
        title: "Test",
        slug: "temp-team",
        sort_order: "0",
        is_visible: "1",
      });
      await post("team/members", {
        name: "Test",
        role: "Editor",
        sort_order: "1",
        is_visible: "1",
        is_leadership: "1",
        photo: upload,
      });
      await post("manage-position", {
        position_type: "lead",
        ids: "1,2",
        max_content: "9",
      });
      await post("manage-position", {
        position_type: "special_event",
        event_name: "Test",
        news_ids: "1,2",
      });
      await post(
        "manage-position/special-event/" + ev.id + "/toggle-status",
        {},
        200,
      );
      await post("national-election-2026/update", {
        "data[result][title_bn]": "Test",
      });
      await post("ramadan-time", {
        title: "Test",
        hijri_year: "1447",
        ramadan_start_date: "2026-02-17",
        "days[0][sehri_end]": "05:00",
        "days[0][iftar]": "18:00",
      });

      const [[article]] = await db.query(
        "SELECT id FROM bn_contents WHERE deleted_at IS NULL LIMIT 1",
      );
      for (const role of [1, 3, 4, 5, 6, 2]) {
        await db.query("UPDATE users SET role_id=? WHERE id=?", [role, me.id]);
        await page.goto("/dashboard");
        for (const link of ["user", "team", "tag", "writer"]) {
          const allowed =
            role === 1 || (role === 6 && ["tag", "writer"].includes(link));
          assert.equal(
            await page
              .locator('.sidebar-menu a[href="/dashboard/' + link + '"]')
              .count(),
            Number(allowed),
            role + " sidebar " + link,
          );
        }
        for (const path of [
          "user",
          "team",
          "writer",
          "tag",
          "category",
          "sub-category",
          "special-category",
          "menu",
          "bn-content/" + article.id + "/history",
          "tag/search?q=a",
          "bn-content",
        ]) {
          const r = await page.request.get(base + path, { maxRedirects: 0 });
          const allowed =
            role === 1 ||
            (role === 6 && ["writer", "tag"].includes(path)) ||
            ["tag/search?q=a", "bn-content"].includes(path);
          assert.equal(r.status(), allowed ? 200 : 302, role + " " + path);
          if (!allowed) assert.equal(r.headers().location, "/dashboard");
        }
      }
      assert.equal(
        (await page.request.get(base + "tag/search?q=a")).status(),
        200,
      );
      assert.equal(
        (
          await page.request.post(base + "ramadan-time", {
            form: { title: "csrf" },
          })
        ).status(),
        419,
      );
      console.log("Role and csrf checks passed");
      await post("change-password", {
        current_password: password,
        password: "newpass123",
        password_confirmation: "newpass123",
      });
      assert.equal(
        (await page.request.get(base + "user", { maxRedirects: 0 })).headers()
          .location,
        "/admin",
      );
      await page.goto("/admin");
      const csrf = await page.locator("[name=_token]").first().inputValue();
      assert.ok((await page.context().cookies()).some((c) => c.httpOnly));
      for (let i = 0; i < 5; i++) {
        const response = await page.request.post("/admin/login", {
          form: { _token: csrf, email: "check@example.com", password: "wrong" },
          maxRedirects: 0,
        });
        assert.equal(response.status(), i === 4 ? 429 : 302);
      }
      assert.equal(failures, 0);
      console.log("passed");
    }
  } finally {
    await browser.close();
    await db.end();
  }
})()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message.slice(0, 500), e.stack.split("\n").slice(-2));
    process.exit(1);
  });
