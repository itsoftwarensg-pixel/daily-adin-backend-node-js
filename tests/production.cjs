// Exercise production middleware locally. No live credentials or writes.
const assert = require("node:assert/strict");
const { request } = require("node:http");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const http = require("node:http");
require("dotenv/config");
assert.ok(["localhost", "127.0.0.1"].includes(process.env.DB_HOST));
assert.notEqual(process.env.NODE_ENV, "production");
Object.assign(process.env, {
  NODE_ENV: "production",
  PORT: "4131",
  APP_URL: "https://admin.example.test",
  ALLOWED_API_DOMAIN: "api.example.test",
  SESSION_SECRET: randomBytes(40).toString("hex"),
});
const { db } = require("../dist/database");
const { refresh } = require("../dist/publishing");
db.pool.config.connectionLimit = 1;
function get(path, host = "admin.example.test") {
  return new Promise((resolve, reject) => {
    const r = request(
      {
        host: "127.0.0.1",
        port: 4131,
        path,
        headers: {
          Host: host,
          "X-Forwarded-Proto": "https",
          "X-Forwarded-Host": host,
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res));
      },
    );
    r.on("error", reject);
    r.end();
  });
}
async function main() {
  await db.query("CREATE TEMPORARY TABLE cache AS SELECT * FROM cache WHERE 0");
  db.on("connection", () => {
    throw Error("Test connection lost");
  });
  const probe = http.createServer(async (req, res) => {
    let body = "";
    for await (const data of req) body += data;
    const valid =
      req.headers.authorization ===
        "Bearer " + process.env.NEWS_REVALIDATION_SECRET &&
      req.method === "POST" &&
      JSON.parse(body).articleId === 123;
    res.writeHead(valid ? 204 : 400).end();
    probe.received = valid;
  });
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  process.env.NEWS_REVALIDATION_URL =
    "http://127.0.0.1:" + probe.address().port;
  process.env.NEWS_REVALIDATION_SECRET = randomBytes(32).toString("hex");
  require("../dist/server");
  for (let n = 0; n < 40; n++) {
    try {
      if (await get("/admin")) break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  const login = await get("/admin");
  assert.equal(login.statusCode, 200);
  const cookie = login.headers["set-cookie"][0];
  for (const property of ["Secure", "HttpOnly", "SameSite=Lax"])
    assert.ok(cookie.includes(property));
  assert.equal((await get("/dashboard")).headers.location, "/admin");
  assert.equal((await get("/admin", "api.example.test")).statusCode, 403);
  assert.equal((await get("/api/v1/health")).statusCode, 403);
  assert.equal(
    (await get("/api/v1/health", "api.example.test")).statusCode,
    200,
  );
  const home = () => get("/api/v1/home?include=lead", "api.example.test");
  assert.equal((await home()).headers["x-cache"], "MISS");
  assert.equal((await home()).headers["x-cache"], "HIT");
  await refresh(123);
  assert.equal(probe.received, true);
  assert.equal((await home()).headers["x-cache"], "MISS");
  probe.close();
  console.log(
    "Passed forwarded HTTPS cookies, host isolation, authentication redirect, home revision and notification delivery to local receiver",
  );
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
