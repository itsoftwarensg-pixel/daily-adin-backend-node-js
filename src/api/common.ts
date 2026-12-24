import { Request, Response } from "express";
import { DateTime } from "luxon";
import { zone, required } from "../database";
import { rows } from "../editorial";

export type Data = Record<string, any>;
export const frontend = required("FRONTEND_URL").replace(/\/+$/, "");
export const origin = (req: Request) => req.protocol + "://" + req.get("host");
export const image = (path: string) =>
  path
    ? (process.env.CDN_URL || required("APP_URL")).replace(/\/+$/, "") +
      "/uploads/" +
      path
    : null;
export const pick = (record: Data, names: string) =>
  Object.fromEntries(names.split(" ").map((key) => [key, record[key] ?? null]));
export const query = (req: Request, key: string) =>
  typeof req.query[key] === "string" ? String(req.query[key]).trim() : "";
export const includes = (req: Request) => query(req, "include").split(",");
export const ok = (res: Response, data: unknown) =>
  res.json({ success: true, data });
export const missing = (res: Response, message = "Resource not found") =>
  res.status(404).json({ success: false, data: [], message });
export const date = (value?: string) =>
  value ? DateTime.fromSQL(value, { zone }) : DateTime.now().setZone(zone);
export const iso = (value: string) =>
  value
    ? date(value).toUTC().toFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'000Z'")
    : null;
const digits = (text: string) =>
  text.replace(/\d/g, (n) => "০১২৩৪৫৬৭৮৯"[Number(n)]);
export function bengali(value?: string, time = false) {
  const d = date(value);
  const month =
    "জানুয়ারি ফেব্রুয়ারি মার্চ এপ্রিল মে জুন জুলাই আগস্ট সেপ্টেম্বর অক্টোবর নভেম্বর ডিসেম্বর".split(
      " ",
    )[d.month - 1];
  const day = "সোমবার মঙ্গলবার বুধবার বৃহস্পতিবার শুক্রবার শনিবার রবিবার".split(" ")[
    d.weekday - 1
  ];
  const label = d.toFormat("dd") + " " + month + " " + d.year;
  return digits(
    time
      ? label +
          ", " +
          d.toFormat("hh:mm") +
          " " +
          (d.hour < 12 ? "এএম" : "পিএম")
      : day + ", " + label,
  );
}
export function calendar() {
  const d = date().minus({ hours: 6 }).startOf("day");
  let start = d.set({ month: 4, day: 14 });
  if (d < start) start = start.minus({ years: 1 });
  let days = d.diff(start, "days").days,
    index = 0;
  // Match the zero-based days in Laravel BengaliDateHelper.
  while (index < 11 && days >= (index < 5 ? 31 : 30)) {
    days -= index < 5 ? 31 : 30;
    index++;
  }
  const month =
    "বৈশাখ জ্যৈষ্ঠ আষাঢ় শ্রাবণ ভাদ্র আশ্বিন কার্তিক অগ্রহায়ণ পৌষ মাঘ ফাল্গুন চৈত্র".split(
      " ",
    )[index];
  return (
    bengali() + ", " + digits(days + " " + month + " " + (start.year - 593))
  );
}
export async function paginate(
  req: Request,
  source: string,
  args: unknown[],
  order: string,
  min = 1,
  max = 50,
) {
  const limit = query(req, "limit");
  const per_page = Math.min(
    max,
    Math.max(min, limit ? parseInt(limit, 10) || 0 : min === 10 ? 10 : 20),
  );
  const p = query(req, "page");
  const current_page =
    /^[1-9]\d*$/.test(p) && Number.isSafeInteger(Number(p) * per_page)
      ? Number(p)
      : 1;
  const offset = (current_page - 1) * per_page;
  const [{ total }] = await rows("SELECT COUNT(*) total FROM " + source, args);
  const data = await rows(
    "SELECT * FROM " + source + " " + order + " LIMIT ? OFFSET ?",
    [...args, per_page, offset],
  );
  return {
    from: data.length ? offset + 1 : null,
    per_page,
    current_page,
    last_page: Math.max(1, Math.ceil(total / per_page)),
    to: data.length ? offset + data.length : null,
    total,
    data,
  };
}

// Bound the cache even when arbitrary include strings are supplied.
const cache = new Map<string, { json: string; at: number }>();
const pending = new Map<string, Promise<string>>();
export async function cached(
  res: Response,
  key: string,
  build: () => Promise<unknown>,
  home = false,
) {
  const entry = cache.get(key),
    age = entry ? Date.now() - entry.at : Infinity;
  const hit = age < (home ? 300000 : 120000);
  function refresh() {
    const active = pending.get(key);
    if (active) return active;
    const task = build()
      .then((data) => {
        const json = JSON.stringify(data);
        if (pending.get(key) === task && Buffer.byteLength(json) < 2000000) {
          if (cache.size >= 64) cache.delete(cache.keys().next().value!);
          cache.set(key, { json, at: Date.now() });
        }
        return json;
      })
      .finally(() => {
        if (pending.get(key) === task) pending.delete(key);
      });
    pending.set(key, task);
    return task;
  }
  if (home) {
    res.set("X-Cache", hit ? "HIT" : "MISS");
    if (hit && age >= 30000) void refresh().catch(console.error);
  }
  res.type("json").send(hit ? entry!.json : await refresh());
}
