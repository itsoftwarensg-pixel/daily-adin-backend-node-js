const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { createHash } = require("node:crypto");
const files = [
  "dist",
  "views",
  "public",
  "package.json",
  "package-lock.json",
  ".env.example",
  "README.md",
  "PHASE_5_CHECKLIST.md",
  "deploy",
  "scripts/preflight.cjs",
];
function validate(name) {
  const stat = fs.lstatSync(name);
  if (
    stat.isSymbolicLink() ||
    /(^|[\\/])(\.env(?!\.example$)|\.local|node_modules|\.git|uploads)([\\/]|$)|\.(sql|pem|key|log)$/i.test(
      name,
    )
  )
    throw Error("Unexpected release entry " + name);
  if (stat.isDirectory())
    for (const child of fs.readdirSync(name)) validate(path.join(name, child));
}
files.forEach(validate);
fs.mkdirSync(".local/releases", { recursive: true });
const output = ".local/releases/dailyadinnode.tar.gz";
execFileSync("tar", ["-czf", output, ...files]);
const hash = createHash("sha256").update(fs.readFileSync(output)).digest("hex");
fs.writeFileSync(
  output + ".sha256",
  hash + "  " + path.basename(output) + "\n",
);
console.log(output, hash);
