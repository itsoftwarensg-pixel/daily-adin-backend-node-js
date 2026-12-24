import { Router } from "express";
import { rows } from "../editorial";
import { includes, query, ok, missing, paginate } from "./common";
import { entity, articles, ordered, latest } from "./resources";

export const catalog = Router();
const kinds: Record<string, string> = {
  categories: "category",
  subcategories: "subcategory",
  divisions: "division",
  districts: "district",
  upazilas: "upazila",
  tags: "tag",
  writers: "writer",
};
export const tables: Record<string, string> = {
  category: "bn_categories",
  subcategory: "bn_sub_categories",
  division: "bd_divisions",
  district: "bd_districts",
  upazila: "bd_upazilas",
  tag: "tags",
  writer: "writers",
};
const children: Record<string, string> = {
  category: "subcategories",
  division: "districts",
  district: "upazilas",
};
const parent: Record<string, string> = {
  subcategory: "category",
  district: "division",
  upazila: "district",
};
export function scope(kind: string) {
  return ["category", "subcategory", "writer"].includes(kind)
    ? " AND deleted_at IS NULL"
    : "";
}
export function filter(
  kind: string,
  value: string | number,
  secondary = false,
): [string, unknown[]] {
  if (kind === "division")
    return [
      "district_id IN (SELECT id FROM bd_districts WHERE division_id=?)",
      [value],
    ];
  if (kind === "tag")
    return [
      "id IN (SELECT p.bn_content_id FROM bn_content_tag p JOIN tags t ON t.id=p.tag_id WHERE t." +
        (/^\d+$/.test(String(value)) ? "id" : "alias") +
        "=?)",
      [value],
    ];
  if (kind === "category" && secondary)
    return [
      "(category_id=? OR FIND_IN_SET(?,secondary_category_ids))",
      [value, value],
    ];
  if (!Object.hasOwn(tables, kind)) return ["1", []];
  return [(kind === "subcategory" ? "sub_category" : kind) + "_id=?", [value]];
}
async function nested(
  kind: string,
  id: number,
  alias: string,
  grand?: string,
  embedded = false,
) {
  const child = kinds[children[kind]];
  const list = await rows(
    "SELECT * FROM ?? WHERE ??=?" +
      (kind === "category"
        ? " AND deleted_at IS NULL" +
          (embedded ? " AND status=1" : "") +
          " ORDER BY sorting"
        : ""),
    [tables[child], kind + "_id", id],
  );
  return list.map((r) =>
    entity(child, { ...r, parent_alias: alias, division_alias: grand }),
  );
}
for (const [path, kind] of Object.entries(kinds)) {
  const table = tables[kind],
    child = children[kind],
    owner = parent[kind];
  const base = "/" + path;
  const where =
    " WHERE 1" +
    scope(kind) +
    (["category", "subcategory", "writer", "tag"].includes(kind)
      ? " AND status=1"
      : "");
  if (!owner || kind === "district")
    catalog.get(base, async (req, res) => {
      const inc = includes(req);
      if (kind === "tag" || kind === "writer") {
        const search = kind === "tag" ? query(req, "search") : "";
        const page = await paginate(
          req,
          table + where + (search ? " AND (name LIKE ? OR alias LIKE ?)" : ""),
          search ? ["%" + search + "%", "%" + search + "%"] : [],
          "",
        );
        return ok(res, {
          ...page,
          data: page.data.map((r) => entity(kind, r)),
        });
      }
      const list = await rows(
        kind === "district"
          ? "SELECT d.*,v.alias parent_alias FROM bd_districts d LEFT JOIN bd_divisions v ON v.id=d.division_id"
          : "SELECT * FROM " +
              table +
              where +
              (kind === "category" ? " ORDER BY sorting" : ""),
      );
      const data = list.map((r) => entity(kind, r));
      if (kind === "category" && inc.includes("subcategories")) {
        const subs = await rows(
          "SELECT * FROM bn_sub_categories WHERE status=1 AND deleted_at IS NULL ORDER BY sorting",
        );
        for (const item of data)
          item.subcategories = subs
            .filter((s) => s.category_id === item.id)
            .map((s) =>
              entity("subcategory", { ...s, parent_alias: item.alias }),
            );
      }
      return ok(res, data);
    });
  const routes = [base + "/:id", base + "/slug/:slug"];
  if (kind === "subcategory" || kind === "upazila")
    routes.push(base + "/slug/:parent/:slug");
  if (child) routes.push(base + "/:id/" + child, base + "/slug/:slug/" + child);
  catalog.get(routes, async (req, res) => {
    const {
      id,
      slug,
      parent: parentSlug,
    } = req.params as Record<string, string>;
    const inc = includes(req);
    if (
      (id && !/^\d+$/.test(id)) ||
      (slug && !["tag", "writer"].includes(kind) && !/^[a-z-]+$/.test(slug)) ||
      (parentSlug && !/^[a-z-]+$/.test(parentSlug))
    )
      return missing(res);
    const listing =
      child && req.path.replace(/\/$/, "").split("/").length === (id ? 4 : 5);
    const args: unknown[] = [id ? "id" : "alias", id || slug];
    let sql =
      "SELECT * FROM " +
      table +
      (listing ? " WHERE 1" + scope(kind) : where) +
      " AND ??=?";
    if (kind === "subcategory" || parentSlug) {
      sql +=
        " AND " +
        owner +
        "_id IN (SELECT id FROM " +
        tables[owner] +
        " WHERE 1" +
        (kind === "subcategory" ? " AND status=1 AND deleted_at IS NULL" : "") +
        (parentSlug ? " AND alias=?" : "") +
        ")";
      if (parentSlug) args.push(parentSlug);
    }
    const [r] = await rows(sql + " LIMIT 1", args);
    if (!r) {
      if (listing && Number(id)) return ok(res, []);
      return missing(
        res,
        listing
          ? kind[0].toUpperCase() + kind.slice(1) + " not found"
          : undefined,
      );
    }
    let p, g;
    if (owner) {
      [p] = await rows("SELECT * FROM ?? WHERE id=?", [
        tables[owner],
        r[owner + "_id"],
      ]);
      r.parent_alias = p?.alias;
      if (kind === "upazila") {
        [g] = await rows("SELECT * FROM bd_divisions WHERE id=?", [
          p?.division_id,
        ]);
        r.division_alias = g?.alias;
        if (p) p.parent_alias = g?.alias;
      }
    }
    if (listing) return ok(res, await nested(kind, r.id, r.alias, p?.alias));
    const data = entity(kind, r, true);
    if (p && inc.includes(owner)) data[owner] = entity(owner, p);
    if (g && inc.includes("division")) data.division = entity("division", g);
    if (child && inc.includes(child))
      data[child] = await nested(kind, r.id, r.alias, p?.alias, true);
    if (inc.includes("contents")) {
      const [condition, values] = filter(kind, r.id);
      data.contents = await articles(
        await latest(" AND " + condition, values),
        inc,
        kind === "writer" ? "writer" : "list",
      );
    }
    if (kind === "category" && inc.includes("position_contents")) {
      const [pos] = await rows(
        "SELECT ids,max_content FROM bn_manage_positions WHERE position_type='category_inner' AND position_type_id=? LIMIT 1",
        [r.id],
      );
      if (pos?.ids) {
        const ids = pos.ids
          .split(",")
          .slice(0, Math.min(5, pos.max_content ?? 5));
        if (ids.length)
          data.position_contents = await articles(
            await ordered(ids.join(",")),
            inc,
          );
      }
    }
    return ok(res, data);
  });
}
