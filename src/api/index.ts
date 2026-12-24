import { Router, ErrorRequestHandler } from "express";
import { rows } from "../editorial";
import { Data, calendar, pick, ok, missing, origin } from "./common";
import { catalog } from "./catalog";
import { home } from "./home";
import { contents } from "./contents";
import { media } from "./media";
import { sitemaps } from "./sitemaps";

export const api = Router({ caseSensitive: true });
api.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") {
    res.set(
      "Access-Control-Allow-Methods",
      req.get("Access-Control-Request-Method") || "GET, HEAD, POST",
    );
    res.set(
      "Access-Control-Allow-Headers",
      req.get("Access-Control-Request-Headers") || "*",
    );
    return res.status(204).end();
  }
  if (
    process.env.NODE_ENV === "production" &&
    req.hostname !== process.env.ALLOWED_API_DOMAIN
  )
    return res
      .status(403)
      .json({ success: false, message: "Unauthorized domain access." });
  res.set("Cache-Control", "no-cache, private");
  next();
});
api.get("/health", async (_req, res) => {
  await rows("SELECT 1");
  res.json({ success: true, status: "ok" });
});
api.get("/datetime-bn", (_req, res) => ok(res, calendar()));
api.get("/menu", async (_req, res) => {
  const [menu] = await rows("SELECT menuItems FROM menus LIMIT 1");
  res.json({ success: !!menu, data: menu ? JSON.parse(menu.menuItems) : [] });
});
api.get("/election", async (_req, res) => {
  const [r] = await rows(
    "SELECT * FROM elections WHERE name='national_election_2026' AND status=1 LIMIT 1",
  );
  if (!r)
    return res
      .status(404)
      .json({ status: false, message: "Dataset not found" });
  return res.json({
    status: true,
    title: r.title,
    slug: r.slug,
    data: JSON.parse(r.data),
  });
});
api.get("/breaking-news", async (_req, res) => {
  const list = await rows(
    "SELECT id,heading,type FROM bn_scrolls WHERE deleted_at IS NULL AND type=IF(EXISTS(SELECT 1 FROM bn_scrolls WHERE deleted_at IS NULL AND type=2),2,1) ORDER BY id DESC",
  );
  return ok(
    res,
    list.map((r) => ({
      ...r,
      type_label: r.type === 2 ? "Breaking" : "General Scroll",
    })),
  );
});
api.get("/ramadan", async (_req, res) => {
  const [r] = await rows(
    "SELECT * FROM ramadan_times WHERE name='ramadan_2026' LIMIT 1",
  );
  if (!r) return missing(res);
  return ok(res, {
    ...pick(r, "title name footnote"),
    hijri_year: Number(r.hijri_year),
    ramadan_start_date: r.ramadan_start_date.slice(0, 10),
    days: Object.values<Data>(JSON.parse(r.days))
      .filter((day) => Number(day.status) !== 2)
      .map((day) => ({
        ...pick(day, "sehri_end iftar fajr duhr asr maghrib isha status"),
        day: Number(day.day),
        enDate: day.enDate.slice(0, 10),
      })),
    division_offsets: Object.values<Data>(JSON.parse(r.division_offsets)).map(
      (div) =>
        pick(div, "division_en_name division_bn_name time_offset_minute"),
    ),
  });
});
api.get("/team", async (req, res) => {
  const departments = await rows(
    "SELECT * FROM team_departments WHERE is_visible=1 ORDER BY sort_order,id",
  );
  const members = await rows(
    "SELECT * FROM team_members WHERE is_visible=1 ORDER BY sort_order,id",
  );
  const member = (m: Data) => ({
    ...pick(m, "id name role"),
    photo: m.photo?.startsWith("team/")
      ? origin(req) + "/storage/" + m.photo
      : m.photo,
    fillPortrait: !!m.fill_portrait,
    portraitClassName: m.portrait_class_name,
  });
  const lead = members.find((m) => m.is_digital_lead);
  return ok(res, {
    leadership: members.filter((m) => m.is_leadership).map(member),
    digitalLead: lead ? member(lead) : null,
    departments: departments.map((d) => ({
      id: d.slug,
      title: d.title,
      members: members.filter((m) => m.team_department_id === d.id).map(member),
    })),
  });
});
api.use(catalog, home, contents, media, sitemaps);
api.use((_req, res) => missing(res));
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error("API error", error.code ?? error.name);
  res
    .status(500)
    .json({ success: false, data: [], message: "An internal error occurred" });
};
api.use(onError);
