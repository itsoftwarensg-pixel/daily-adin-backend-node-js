// Share an ephemeral notification secret with the local frontend only.
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const path = require("node:path");
const { parse } = require("dotenv");
const fs = require("node:fs");
const env = parse(fs.readFileSync(".env"));
const front = path.resolve("../dailyadin.com");
const next = path.join(front, "node_modules/next/dist/bin/next");
if (!fs.existsSync(next))
  throw Error("Install the sibling Next.js dependencies first");
if (
  (process.env.NODE_ENV || env.NODE_ENV) === "production" ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || env.DB_HOST)
)
  throw Error("Local database and development mode required");
const port = Number(process.env.PORT || env.PORT);
const site = "http://127.0.0.1:4125";
const admin = "http://127.0.0.1:" + port;
const shared = {
  ...process.env,
  NEWS_REVALIDATION_SECRET: randomBytes(32).toString("hex"),
};
let stopping = false;
const children = [];
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
}
function start(args, cwd, extra) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...shared, ...extra },
    stdio: "inherit",
    windowsHide: true,
  });
  children.push(child);
  child.on("error", (err) => {
    console.error(err.message);
    stop(1);
  });
  child.on("exit", (code) => stop(code ?? 1));
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
start(["dist/server.js"], process.cwd(), {
  APP_URL: admin,
  NEWS_REVALIDATION_URL: site + "/api/revalidate-news",
});
start(
  [next, "dev", "--turbopack", "--hostname", "127.0.0.1", "-p", "4125"],
  front,
  { BASE_URL: admin + "/api/v1", NEXT_TELEMETRY_DISABLED: "1" },
);
console.log("Admin", admin + "/admin", "Frontend", site);
async function checkNext() {
  for (let attempt = 0; attempt < 30 && !stopping; attempt++) {
    try {
      const response = await fetch(site + "/api/revalidate-news", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + shared.NEWS_REVALIDATION_SECRET,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ articleId: null }),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 204) {
        console.log("Next.js cache refresh verified (204)");
        return;
      }
      console.warn("Next.js cache refresh returned", response.status);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  if (!stopping) console.warn("Could not verify local Next.js cache refresh");
}
if (process.argv.includes("--verify")) checkNext();
