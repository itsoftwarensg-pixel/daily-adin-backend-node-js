import sanitizeHtml from "sanitize-html";
import { Request, Response, RequestHandler } from "express";
import { PoolConnection, RowDataPacket, ResultSetHeader } from "mysql2/promise";
import { DateTime } from "luxon";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { mkdir, realpath, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { db, zone, required } from "./database";

export type Fields = Record<string, string | number | null>;
export const now = () =>
  DateTime.now().setZone(zone).toFormat("yyyy-MM-dd HH:mm:ss");
export async function rows(
  sql: string,
  params: unknown[] = [],
  connection?: PoolConnection,
) {
  return (await (connection ?? db).query<RowDataPacket[]>(sql, params))[0];
}

export function fields(body: Request["body"], names: string): Fields {
  const values: Fields = {};
  for (const name of names.split(" ")) {
    const value = body[name];
    values[name] = typeof value === "string" ? value.trim() || null : null;
  }
  return values;
}

export async function save(
  connection: PoolConnection,
  table: string,
  data: Fields,
  id?: number,
) {
  const time = now();
  data.updated_at = time;
  if (id) {
    await connection.query("UPDATE ?? SET ? WHERE id=?", [table, data, id]);
    return id;
  }
  data.created_at = time;
  const [result] = await connection.query<ResultSetHeader>(
    "INSERT INTO ?? SET ?",
    [table, data],
  );
  return result.insertId;
}

export async function redirect(
  req: Request,
  res: Response,
  url: string,
  flash: Record<string, string>,
) {
  req.session.flash = flash;
  await new Promise<void>((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
  res.redirect(url);
}

export const roles =
  (...ids: number[]): RequestHandler =>
  (req, res, next) => {
    if (ids.includes(Number(res.locals.user.role_id))) return next();
    return redirect(req, res, "/dashboard", { error: "Permission denied!" });
  };

export function bangla(date: string) {
  if (!date) return "";
  const months =
    "জানুয়ারি ফেব্রুয়ারি মার্চ এপ্রিল মে জুন জুলাই আগস্ট সেপ্টেম্বর অক্টোবর নভেম্বর ডিসেম্বর".split(
      " ",
    );
  const time = DateTime.fromSQL(date, { zone });
  const formatted =
    time.toFormat("dd") +
    " " +
    months[time.month - 1] +
    " " +
    time.toFormat("yyyy, hh:mm") +
    (time.hour < 12 ? " এএম" : " পিএম");
  return formatted.replace(/\d/g, (digit) => "০১২৩৪৫৬৭৮৯"[Number(digit)]);
}

export function render(
  req: Request,
  res: Response,
  page: string,
  data: Record<string, unknown>,
) {
  const oldInput = req.session.oldInput ?? {};
  delete req.session.oldInput;
  const section = (type: string) =>
    existsSync("views/" + page + "-" + type + ".ejs")
      ? page + "-" + type
      : null;
  res.render("layout", {
    title: "Daily Adin | Dashboard",
    page,
    styles: section("css"),
    scripts: section("js"),
    frontend:
      process.env.FRONTEND_URL?.replace(/\/$/, "") ?? "https://dailyadin.com",
    asset: (file: string) => "/" + file,
    request: (key: string, fallback = "") => req.query[key] ?? fallback,
    old: (key: string, fallback = "") => oldInput[key] ?? fallback,
    errors: Object.fromEntries(
      Object.entries(res.locals.flash ?? {}).filter(
        ([key]) => !["message", "success", "error"].includes(key),
      ),
    ),
    oldContents: Object.values(oldInput.contents ?? {}),
    safeDescription: (html: string | null) =>
      sanitizeHtml(html ?? "", {
        allowedAttributes: { ...sanitizeHtml.defaults.allowedAttributes, "*": ["style"] },
        allowedStyles: { "*": { "text-align": [/^(left|right|center|justify)$/] } },
      }),
    defaultImg: "/adminAssets/no_image.png",
    videoCategories: { 1: "নিউজ", 2: "বিশ্ব", 3: "বিনোদন" },
    notice: (key: string) => res.locals.flash[key],
    mediaUrl: (file: string) =>
      (process.env.CDN_URL || process.env.APP_URL)?.replace(/\/$/, "") +
      "/" +
      file,
    positionTitle: (value: string) =>
      value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    isoDate: (date: string) => date.slice(0, 10),
    fileIcon: (extension: string) => {
      const ext = extension.toLowerCase().replace(/[^a-z0-9]/g, "");
      const [icon, color] =
        ext === "pdf"
          ? ["-pdf", "#e74c3c"]
          : ["doc", "docx"].includes(ext)
            ? ["-word", "#3498db"]
            : ["xls", "xlsx"].includes(ext)
              ? ["-excel", "#27ae60"]
              : ext === "mp3"
                ? ["-audio", "#9b59b6"]
                : ext === "mp4"
                  ? ["-video", "#e67e22"]
                  : ["jpg", "jpeg", "png", "webp", "svg"].includes(ext)
                    ? ["-image", "#f1c40f"]
                    : ["", "#7f8c8d"];
      return (
        '<span class="file-badge" style="color:' +
        color +
        "; border: 0px solid" +
        color +
        '; font-size:12px; padding:2px 8px; border-radius:4px; display:inline-block; margin:2px;"><i class="fa fa-file' +
        icon +
        '-o"></i> ' +
        ext +
        "</span>"
      );
    },
    canPublish: [1, 2, 6].includes(Number(res.locals.user.role_id)),
    bangla,
    english: (date: string) =>
      DateTime.fromSQL(date, { zone }).toFormat("MMMM d, yyyy hh:mm:ss a"),
    statuses: [
      { id: 1, name: "Active" },
      { id: 2, name: "Inactive" },
    ],
    yesNo: [
      { id: 1, name: "Yes" },
      { id: 2, name: "No" },
    ],
    scrollTypes: [
      { id: 1, type: "General Scroll" },
      { id: 2, type: "Breaking" },
    ],
    ...data,
  });
}

export function pagination(req: Request, total: number, size: number) {
  const page = Math.max(
    1,
    Math.min(Number.parseInt(String(req.query.page)) || 1, 100000000),
  );
  const last = Math.max(1, Math.ceil(total / size));
  const numbers: number[] = [];
  for (let i = 1; i <= last; i++) {
    if (
      last < 14 ||
      i <= 2 ||
      i > last - 2 ||
      Math.abs(i - page) <= 3 ||
      (page <= 7 && i <= 10) ||
      (page > last - 7 && i > last - 10)
    )
      numbers.push(i);
  }
  const href = (n: number) => {
    const url = new URL(req.originalUrl, "http://localhost");
    url.searchParams.set("page", String(n));
    return url.pathname + url.search;
  };
  return { page, last, numbers, href, offset: (page - 1) * size, size, total };
}

declare module "express-session" {
  interface SessionData {
    oldInput?: Record<string, string>;
  }
}

export function invalid(
  req: Request,
  res: Response,
  url: string,
  errors: Record<string, string>,
) {
  if (req.get("accept")?.includes("application/json")) {
    res.status(422).json({
      message: Object.values(errors)[0],
      errors: Object.fromEntries(
        Object.entries(errors).map(([key, value]) => [key, [value]]),
      ),
    });
    return;
  }
  const {
    _token,
    _method,
    password,
    password_confirmation,
    current_password,
    ...input
  } = req.body;
  req.session.oldInput = input;
  return redirect(req, res, url, errors);
}

export function validate(data: Fields, names: string[]) {
  const errors: Record<string, string> = {};
  for (const name of names) {
    if (!data[name])
      errors[name] = "The " + name.replaceAll("_", " ") + " field is required.";
  }
  return errors;
}

const root = path.resolve(required("UPLOAD_ROOT"));
async function removeUpload(file: string) {
  try {
    const full = await realpath(path.resolve(root, file));
    if (full.startsWith((await realpath(root)) + path.sep)) await unlink(full);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT")
      console.error("Upload cleanup failed");
  }
}

export async function imageErrors(
  files: Express.Multer.File[],
  allowed: string[],
) {
  const errors: Record<string, string> = {};
  for (const file of files) {
    const ext = path.extname(file.originalname).slice(1).toLowerCase();
    const format = await sharp(file.buffer)
      .metadata()
      .then((info) => info.format)
      .catch(() => null);
    if (
      !allowed.includes(file.fieldname) ||
      !["jpg", "jpeg", "png", "gif", "webp"].includes(ext) ||
      format !== (ext === "jpg" ? "jpeg" : ext)
    ) {
      errors[file.fieldname] =
        "The " +
        file.fieldname.replaceAll("_", " ") +
        " field must be an image.";
    }
    if (file.fieldname === "bg_image_path" && file.size > 600 * 1024)
      errors.bg_image_path =
        "The bg image path field must not be greater than 600 kilobytes.";
  }
  return errors;
}

export async function storeImage(file: Express.Multer.File) {
  const month = DateTime.now().setZone(zone).toFormat("MMMMyyyy");
  const name =
    path.parse(file.originalname).name.replace(/[^a-zA-Z0-9_-]/g, "") ||
    "upload";
  const relative =
    month +
    "/" +
    name +
    "-" +
    randomBytes(16).toString("hex") +
    path.extname(file.originalname).toLowerCase();
  await mkdir(path.join(root, month), { recursive: true });
  await writeFile(path.join(root, relative), file.buffer, { flag: "wx" });
  return relative;
}

export async function transaction<T>(
  work: (
    connection: PoolConnection,
    uploads: (
      data: Fields,
      files: Express.Multer.File[],
      previous?: RowDataPacket,
    ) => Promise<void>,
  ) => Promise<T>,
) {
  const connection = await db.getConnection();
  const created: string[] = [];
  const replaced: string[] = [];
  async function uploads(
    data: Fields,
    files: Express.Multer.File[],
    previous?: RowDataPacket,
  ) {
    for (const file of files) {
      const stored = await storeImage(file);
      created.push(stored);
      data[file.fieldname] = stored;
      if (previous?.[file.fieldname]) replaced.push(previous[file.fieldname]);
    }
  }
  try {
    await connection.beginTransaction();
    const result = await work(connection, uploads);
    await connection.commit();
    await Promise.all(replaced.map(removeUpload));
    return result;
  } catch (error) {
    await connection.rollback();
    await Promise.all(created.map(removeUpload));
    throw error;
  } finally {
    connection.release();
  }
}
