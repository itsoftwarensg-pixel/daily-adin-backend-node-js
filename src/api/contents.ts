import { Router } from "express";
import { rows, transaction } from "../editorial";
import { missing, query, ok, includes, paginate } from "./common";
import { published, articles } from "./resources";
import { filter, tables, scope } from "./catalog";

export const contents = Router();
contents.get(["/contents", "/archive", "/content-search"], async (req, res) => {
  const q = (name: string) => query(req, name);
  let source = published;
  const args: unknown[] = [];
  function add(condition: string, values: unknown[]) {
    source += " AND " + condition;
    args.push(...values);
  }
  const action = req.path.replace(/\/$/, "");
  if (action === "/contents") {
    const kind = q("for"),
      slug = q("slug");
    let id = q("id");
    if (Object.hasOwn(tables, kind)) {
      if (!id && slug && kind !== "tag") {
        const [record] = await rows(
          "SELECT id FROM ?? WHERE alias=?" + scope(kind) + " LIMIT 1",
          [tables[kind], slug],
        );
        id = record?.id;
      }
      if (id && id !== "0") add(...filter(kind, id, true));
    }
  } else if (action === "/archive") {
    if (q("keyword"))
      add(
        "(heading LIKE ? OR content_details LIKE ?)",
        Array(2).fill("%" + q("keyword") + "%"),
      );
    if (q("date_start"))
      q("date_end")
        ? add("created_at BETWEEN ? AND ?", [
            q("date_start") + " 00:00:00",
            q("date_end") + " 23:59:59",
          ])
        : add("DATE(created_at)=?", [q("date_start")]);
    for (const kind of [
      "category",
      "division",
      "district",
      "upazila",
      "writer",
    ]) {
      const id = q(kind + "_id");
      if (id && id !== "0") add(...filter(kind, id, true));
    }
  } else {
    if (!q("heading") || q("heading") === "0") return ok(res, []);
    add("heading LIKE ?", ["%" + q("heading") + "%"]);
  }
  const page = await paginate(
    req,
    source,
    args,
    "ORDER BY created_at DESC",
    10,
    100,
  );
  return ok(res, {
    ...page,
    data: await articles(
      page.data,
      includes(req),
      action === "/content-search" ? "search" : "list",
    ),
  });
});

async function count(id: string, share = false) {
  return transaction(async (c) => {
    const [item] = await rows(
      "SELECT id,share_count FROM " + published + " AND id=? FOR UPDATE",
      [id],
      c,
    );
    if (!item) return null;
    if (share) {
      const share_count = Number(item.share_count) + 1;
      await c.execute("UPDATE bn_contents SET share_count=? WHERE id=?", [
        share_count,
        item.id,
      ]);
      return { share_count };
    }
    const [hit] = await rows(
      "SELECT total_hits FROM bn_total_hits WHERE bn_content_id=? LIMIT 1",
      [item.id],
      c,
    );
    await c.execute(
      hit
        ? "UPDATE bn_total_hits SET total_hits=total_hits+1 WHERE bn_content_id=? LIMIT 1"
        : "INSERT INTO bn_total_hits (bn_content_id,total_hits) VALUES (?,1)",
      [item.id],
    );
    return true;
  });
}
contents.post(
  ["/contents/:id/view", "/contents/:id/share"],
  async (req, res) => {
    const share = req.path.replace(/\/$/, "").endsWith("/share");
    const id = String(req.params.id);
    if (!(share ? /^[1-9]\d*$/ : /^\d+$/).test(id)) return missing(res);
    const result = await count(id, share);
    if (!result) return missing(res);
    return share ? ok(res, result) : res.status(204).end();
  },
);
contents.get("/contents/:id", async (req, res) => {
  const id = String(req.params.id);
  if (!/^\d+$/.test(id)) return missing(res);
  const list = await rows("SELECT * FROM " + published + " AND id=?", [id]);
  if (!list.length) return missing(res);
  if (query(req, "count_view") !== "0")
    await count(id).catch(() => console.warn("View count failed", id));
  return ok(res, (await articles(list, includes(req), "detail"))[0]);
});
