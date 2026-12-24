import { Router, RequestHandler } from "express";
import {
  fields,
  imageErrors,
  invalid,
  redirect,
  render,
  rows,
  save,
  transaction,
  validate,
} from "./editorial";
import { refresh } from "./publishing";

export const sections = Router();
const positions = Router();
sections.use("/manage-position", positions);
const types = [
  "category_home",
  "category_inner",
  "lead",
  "trending_tag",
  "scroll",
  "special_event",
  "special",
];
const base = "/dashboard/manage-position/";
positions.get("/", (req, res) =>
  render(req, res, "manage-position/index", {
    enums: types.map((value) => ({ value })),
  }),
);
async function items(ids: string, tags = false) {
  const keys = String(ids || "")
    .split(",")
    .filter(Boolean);
  if (!keys.length) return [];
  return rows(
    "SELECT * FROM ?? WHERE id IN (?)" +
      (tags ? "" : " AND deleted_at IS NULL") +
      " ORDER BY FIELD(id,?)",
    [tags ? "tags" : "bn_contents", keys, keys],
  );
}
positions.get(["/search", "/search-tag"], async (req, res) => {
  const term = "%" + (req.query.term ?? "") + "%";
  const matches =
    req.path === "/search-tag"
      ? await rows(
          "SELECT id,name FROM tags WHERE id LIKE ? OR name LIKE ? OR alias LIKE ? LIMIT 10",
          [term, term, term],
        )
      : await rows(
          "SELECT id,heading name FROM bn_contents WHERE show_content=1 AND deleted_at IS NULL AND (id LIKE ? OR heading LIKE ?) LIMIT 10",
          [term, term],
        );
  res.json(
    matches.map(({ id, name }) => ({
      id,
      value: id + " | " + name,
      label: id + " | " + name,
    })),
  );
});
positions.get("/special-event", async (req, res) => {
  render(req, res, "manage-position/special-event", {
    specialEvents: await rows(
      "SELECT * FROM bn_manage_special_event ORDER BY id DESC",
    ),
  });
});
positions.get(
  ["/special-event/create", "/special-event/:id/edit"],
  async (req, res) => {
    const event = req.params.id
      ? (
          await rows("SELECT * FROM bn_manage_special_event WHERE id=?", [
            req.params.id,
          ])
        )[0]
      : null;
    if (req.params.id && !event) return res.sendStatus(404);
    render(req, res, "manage-position/special-event-form", {
      specialEvent: event,
      contents: await items(event?.news_ids),
    });
  },
);
positions.post("/special-event/:id/toggle-status", async (req, res) => {
  const active_status = await transaction(async (c) => {
    const [event] = await rows(
      "SELECT active_status FROM bn_manage_special_event WHERE id=? FOR UPDATE",
      [req.params.id],
      c,
    );
    if (!event) return;
    const state = event.active_status == 1 ? 2 : 1;
    await c.execute(
      "UPDATE bn_manage_special_event SET active_status=? WHERE id=?",
      [state, req.params.id],
    );
    return state;
  });
  if (!active_status) return res.sendStatus(404);
  await refresh(null);
  res.json({ success: true, active_status });
});
positions.get(
  ["/category-combined", "/category-home", "/category-inner"],
  async (req, res) => {
    const categories = await rows(
      "SELECT * FROM bn_categories WHERE status=1 AND deleted_at IS NULL",
    );
    const categoryId = req.query.category_id || categories[0]?.id;
    const list = await rows(
      "SELECT * FROM bn_manage_positions WHERE position_type_id=?",
      [categoryId],
    );
    const homePosition = list.find((r) => r.position_type === "category_home");
    const innerPosition = list.find(
      (r) => r.position_type === "category_inner",
    );
    render(req, res, "manage-position/category-combined", {
      categories,
      categoryId,
      homePosition,
      innerPosition,
      homeContents: await items(homePosition?.ids),
      innerContents: await items(innerPosition?.ids),
    });
  },
);
positions.get(
  ["/lead", "/special", "/scroll", "/trending-tag"],
  async (req, res) => {
    const value = req.path.slice(1).replace("-", "_");
    const [position] = await rows(
      "SELECT * FROM bn_manage_positions WHERE position_type=? LIMIT 1",
      [value],
    );
    const records = await items(position?.ids, value === "trending_tag");
    render(req, res, "manage-position" + req.path, {
      position,
      positionType: { value },
      contents: records,
      tags: records,
    });
  },
);
positions.post("/", async (req, res) => {
  const body = req.body;
  if (body.position_type === "special_event") {
    const data = fields(body, "event_name event_url news_ids");
    const id = Number(body.event_id);
    const errors = validate(data, ["event_name"]);
    for (const key of ["event_name", "event_url"])
      if (String(data[key]).length > 255)
        errors[key] = "Maximum length is 255.";
    if (Object.keys(errors).length)
      return invalid(
        req,
        res,
        base + "special-event/" + (id ? id + "/edit" : "create"),
        errors,
      );
    data.active_status = body.active_status ? 1 : 2;
    if (id)
      await rows("UPDATE bn_manage_special_event SET ? WHERE id=?", [data, id]);
    else await rows("INSERT INTO bn_manage_special_event SET ?", [data]);
    await refresh(null);
    return redirect(req, res, base + "special-event", {
      message: id
        ? "Special Event updated successfully"
        : "Special Event created successfully",
    });
  }
  const data = fields(body, "position_type position_type_id ids max_content");
  const type = String(data.position_type);
  if (
    !types.includes(type) ||
    [data.position_type_id, data.max_content].some(
      (v) => v !== null && !/^\d+$/.test(String(v)),
    )
  )
    return res.sendStatus(422);
  await transaction(async (c) => {
    const [old] = await rows(
      "SELECT id FROM bn_manage_positions WHERE position_type=? AND position_type_id <=> ? LIMIT 1 FOR UPDATE",
      [type, data.position_type_id],
      c,
    );
    await save(c, "bn_manage_positions", data, old?.id);
  });
  await refresh(null);
  return redirect(
    req,
    res,
    base +
      (type.startsWith("category_")
        ? "category-combined?category_id=" + data.position_type_id
        : type.replace("_", "-")),
    { message: "Position updated successfully" },
  );
});

sections.get("/national-election-2026", async (req, res) => {
  const [dataset] = await rows(
    "SELECT * FROM elections WHERE name='national_election_2026' AND status=1 LIMIT 1",
  );
  if (!dataset) return res.sendStatus(404);
  render(req, res, "election/election-2026", {
    dataset,
    data: JSON.parse(dataset.data),
  });
});
sections.post("/national-election-2026/update", async (req, res) => {
  if (!req.body.data || typeof req.body.data !== "object")
    return res.sendStatus(422);
  await rows(
    "UPDATE elections SET data=?,updated_at=NOW() WHERE name='national_election_2026' LIMIT 1",
    [JSON.stringify(req.body.data)],
  );
  return redirect(req, res, "/dashboard/national-election-2026", {
    message: "Election Data Updated!",
  });
});
sections.get("/ramadan-time", async (req, res) => {
  const [ramadan] = await rows(
    "SELECT * FROM ramadan_times WHERE name='ramadan_2026' LIMIT 1",
  );
  if (!ramadan) return res.sendStatus(404);
  for (const key of ["days", "division_offsets"])
    ramadan[key] = Object.values(JSON.parse(ramadan[key]));
  render(req, res, "ramadan/index", { ramadan });
});
sections.post("/ramadan-time", async (req, res) => {
  const data = fields(req.body, "title hijri_year ramadan_start_date footnote");
  const days = Object.values<Record<string, string>>(req.body.days ?? {});
  if (!days.length || days.some((day) => !day.sehri_end || !day.iftar))
    return redirect(req, res, "/dashboard/ramadan-time", {
      error: "Invalid data!",
    });
  for (const day of days)
    if (Array.isArray(day.status)) day.status = day.status.at(-1) ?? "2";
  data.days = JSON.stringify(days);
  data.division_offsets = JSON.stringify(
    Object.values(req.body.division_offsets ?? {}),
  );
  await rows(
    "UPDATE ramadan_times SET ?, updated_at=NOW() WHERE name='ramadan_2026' LIMIT 1",
    [data],
  );
  return redirect(req, res, "/dashboard/ramadan-time", {
    message: "Ramadan time updated successfully!",
  });
});

for (const slug of ["home-video-section", "star-program"]) {
  const video = slug === "home-video-section";
  const table = video ? "home_video_sections" : "star_programs";
  const route = "/" + slug;
  const url = "/dashboard" + route;
  sections.get(route, async (req, res) => {
    const [item] = await rows("SELECT * FROM ?? WHERE id=1", [table]);
    render(req, res, slug + "/index", {
      [video ? "video" : "starProgram"]: item ?? {
        type: 2,
        is_live: 2,
        status: 1,
      },
    });
  });
  const write: RequestHandler = async (req, res) => {
    const data = fields(
      req.body,
      video
        ? "heading embed_code type is_live status"
        : "identity details quote video_link status",
    );
    const errors = validate(
      data,
      video ? ["embed_code", "type", "is_live"] : ["status"],
    );
    const files = (req.files as Express.Multer.File[]) || [];
    Object.assign(errors, await imageErrors(files, video ? [] : ["photo"]));
    if (
      files.some((f) => f.size > 2048 * 1024 || /\.webp$/i.test(f.originalname))
    )
      errors.photo = "Use a JPEG, PNG or GIF up to 2048 kilobytes.";
    if (Object.keys(errors).length) return invalid(req, res, url, errors);
    await transaction(async (c, uploads) => {
      const [previous] = await rows(
        "SELECT * FROM ?? WHERE id=1 FOR UPDATE",
        [table],
        c,
      );
      await uploads(data, files, previous);
      if (!previous) data.id = 1;
      await save(c, table, data, previous?.id);
    });
    return redirect(req, res, url, {
      message: video
        ? "Home video section updated successfully!"
        : "Star Program section updated successfully!",
    });
  };
  sections.post(route, write);
  if (video) {
    sections.get(route + "/:id/edit", (_req, res) => res.redirect(url));
    sections
      .route(route + "/:id")
      .put(write)
      .patch(write);
  }
}

