import express, { Request, Response, NextFunction } from "express";
import session from "express-session";
import fileStore from "session-file-store";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { rateLimit, ipKeyGenerator, MemoryStore } from "express-rate-limit";
import bcrypt from "bcryptjs";
import isEmail from "validator/lib/isEmail";
import { RowDataPacket } from "mysql2";
import { DateTime } from "luxon";
import { db, required, zone, dashboardCounts } from "./database";
import multer from "multer";
import { catalog } from "./catalog";
import { news } from "./news";
import { management } from "./management";
import { team } from "./team";
import { sections } from "./sections";
import { reports } from "./reports";
import { api } from "./api";
import menu from "./menu.json";

declare module "express-session" {
  interface SessionData {
    userId?: number;
    csrf?: string;
    intended?: string;
    flash?: Record<string, string>;
  }
}

const app = express();
const production = process.env.NODE_ENV === "production";
const host = new URL(required("APP_URL")).hostname;
const lifetime = Number(required("SESSION_LIFETIME")) * 60;
const FileStore = fileStore(session);
app.disable("x-powered-by");
if (production) required("ALLOWED_API_DOMAIN");
app.use("/api/v1", api);
app.set("view engine", "ejs");
if (production) app.set("trust proxy", "loopback");
app.use(express.static("public"));
app.use(
  "/storage/team",
  express.static(required("TEAM_ROOT"), { index: false }),
);
app.use(
  "/uploads",
  express.static(required("UPLOAD_ROOT"), {
    index: false,
    setHeaders(res) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "sandbox");
    },
  }),
);
app.use(["/adminAssets", "/uploads"], (_req, res) => res.sendStatus(404));
app.get("/", (_req, res) => res.redirect("/admin"));
app.use(["/admin", "/dashboard"], (req, res, next) => {
  if (production && req.hostname !== host) {
    res.status(403).send("Unauthorized domain access.");
    return;
  }
  res.set("Cache-Control", "no-store");
  next();
});
app.use(express.urlencoded({ extended: true, limit: "4mb" }));
app.use(express.json());
const sessions = new FileStore({
  path: ".local/sessions",
  ttl: lifetime,
  retries: 1,
});
// Windows may briefly lock a session file when another request reads it.
for (const operation of ["set", "touch"] as const) {
  const writeSession = sessions[operation]!.bind(sessions);
  sessions[operation] = (id, data, callback) => {
    function persist(attempt: number) {
      writeSession(id, data, (error) => {
        if (error?.code === "EPERM" && attempt < 4) {
          setTimeout(() => persist(attempt + 1), 25 * (attempt + 1));
        } else callback?.(error);
      });
    }
    persist(0);
  };
}
app.use(
  session({
    name: "dailyadin.node",
    secret: required("SESSION_SECRET"),
    store: sessions,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: production,
      maxAge: lifetime * 1000,
    },
    rolling: true,
    resave: false,
    saveUninitialized: false,
  }),
);

app.use("/dashboard", activeUser);

app.use("/dashboard", (req, res, next) =>
  multer({
    limits: {
      files: req.path.startsWith("/photo-album") ? 100 : 4,
      fileSize: req.path.startsWith("/media-file")
        ? 20 * 1024 * 1024
        : req.path.startsWith("/photo-album")
          ? 301 * 1024
          : 8 * 1024 * 1024,
      fields: 1000,
      fieldSize: 4 * 1024 * 1024,
    },
  }).any()(req, res, next),
);
app.use((req, res, next) => {
  const csrf = (req.session.csrf ??= randomBytes(32).toString("hex"));
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const token =
      req.body?._token ?? req.query._token ?? req.get("X-CSRF-TOKEN");
    if (
      typeof token !== "string" ||
      Buffer.byteLength(token) !== csrf.length ||
      !timingSafeEqual(Buffer.from(token), Buffer.from(csrf))
    ) {
      res.status(419).send("Page Expired");
      return;
    }
  }
  if (
    req.method === "POST" &&
    ["PUT", "PATCH", "DELETE"].includes(req.body?._method)
  ) {
    req.method = req.body._method;
  }
  res.locals.csrf = csrf;
  res.locals.flash = req.session.flash ?? {};
  delete req.session.flash;
  next();
});

function resetSession(req: Request) {
  return new Promise<void>((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
}

async function redirectAfterSave(req: Request, res: Response, path: string) {
  await new Promise<void>((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
  res.redirect(path);
}

function loginForm(req: Request, res: Response, flash: Record<string, string>) {
  req.session.flash = flash;
  return redirectAfterSave(req, res, "/admin");
}

app.get("/admin", (req, res) => {
  if (req.session.userId) res.redirect("/dashboard");
  else res.render("login");
});

const loginLimit = rateLimit({
  windowMs: 60000,
  limit: 5,
  message: "Too Many Attempts.",
});
const failures = new MemoryStore();
failures.init({ windowMs: 60000 } as Parameters<MemoryStore["init"]>[0]);

app.post("/admin/login", loginLimit, async (req, res) => {
  const email =
    typeof req.body?.email === "string" ? req.body.email.trim() : "";
  const password =
    typeof req.body?.password === "string" ? req.body.password : "";
  const errors: Record<string, string> = {};
  if (!email) errors.email = "The email field is required.";
  else if (!isEmail(email))
    errors.email = "The email field must be a valid email address.";
  if (!password.trim()) errors.password = "The password field is required.";
  if (Object.keys(errors).length) return loginForm(req, res, errors);

  const key = email.toLowerCase() + "|" + ipKeyGenerator(req.ip!);
  const previous = await failures.get(key);
  if (previous && previous.totalHits >= 5 && previous.resetTime! > new Date()) {
    return loginForm(req, res, {
      email: "Too many login attempts. Please try again later.",
    });
  }
  const [rows] = await db.execute<RowDataPacket[]>(
    "SELECT id, password, status FROM users WHERE email=? AND deleted_at IS NULL LIMIT 1",
    [email],
  );
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password))) {
    await failures.increment(key);
    return loginForm(req, res, { error: "Login details are not valid" });
  }
  const destination = req.session.intended ?? "/dashboard";
  await resetSession(req);
  if (Number(user.status) !== 1) {
    return loginForm(req, res, {
      error: "Invalid user. Please contact your system admin.",
    });
  }
  await failures.resetKey(key);
  req.session.userId = user.id;
  await redirectAfterSave(req, res, destination);
});

async function activeUser(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    if (req.method === "GET") req.session.intended = req.originalUrl;
    await redirectAfterSave(req, res, "/admin");
    return;
  }
  const [rows] = await db.execute<RowDataPacket[]>(
    `
    SELECT u.id, u.name, u.email, u.phone, u.updated_at, u.photo, u.status, u.role_id, u.created_at, r.name AS role
    FROM users u LEFT JOIN roles r ON r.id=u.role_id AND r.deleted_at IS NULL
    WHERE u.id=? AND u.deleted_at IS NULL`,
    [req.session.userId],
  );
  const user = rows[0];
  if (!user || Number(user.status) !== 1) {
    await resetSession(req);
    return loginForm(
      req,
      res,
      user ? { error: "Your account is inactive." } : {},
    );
  }
  user.joined = DateTime.fromSQL(user.created_at, { zone })
    .setLocale("en")
    .toFormat("MMMM d, yyyy");
  res.locals.user = user;
  res.locals.menu = menu;
  res.locals.visible = (entry: { roles?: number[] }) =>
    !entry.roles || entry.roles.includes(Number(user.role_id));
  res.locals.active = (item: { url: string }) =>
    req.originalUrl.split("?")[0] === item.url ||
    req.originalUrl.startsWith(item.url + "/");
  next();
}

app.get("/dashboard", async (_req, res) => {
  res.render("layout", {
    title: "Daily Adin | Dashboard",
    page: "dashboard",
    counts: await dashboardCounts(),
  });
});
app.get("/dashboard/logout", async (req, res) => {
  await resetSession(req);
  await loginForm(req, res, { message: "You are logged out!" });
});
app.use("/dashboard/team", team);
app.use("/dashboard", reports, management, sections, catalog, news);
app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error.message);
  if (res.headersSent) return _next(error);
  if (error instanceof multer.MulterError)
    return res.status(422).send(error.message);
  res.status(500).send("Server Error");
});

const port = Number(required("PORT"));
db.query("SELECT 1")
  .then(() => {
    app.listen(port, "127.0.0.1", () =>
      console.log("Daily Adin listening on port", port),
    );
  })
  .catch((error) => {
    console.error("Database connection failed", error.code);
    process.exit(1);
  });
