import { Router } from "express";
import {
  fields,
  imageErrors,
  invalid,
  now,
  pagination,
  redirect,
  render,
  roles,
  rows,
  save,
  transaction,
  validate,
} from "./editorial";
import { DateTime } from "luxon";
import { zone } from "./database";

export const catalog = Router();
const metadata = "meta_title meta_keywords meta_description description";
const categoryFields = "name alias sorting status " + metadata;
const locationFields = "name name_bn alias " + metadata;
const resources = [
  {
    slug: "category",
    table: "bn_categories",
    key: "category",
    columns: categoryFields,
    label: "category",
    created: "New category added!",
    deleted: "Category",
  },
  {
    slug: "sub-category",
    table: "bn_sub_categories",
    key: "subCategory",
    columns: "category_id " + categoryFields,
    label: "sub-category",
    deleted: "Sub Category",
  },
  {
    slug: "special-category",
    table: "bn_special_categories",
    key: "specialCategory",
    columns: "name alias end_note description sorting status",
    label: "special category",
    created: "New special category added!",
    deleted: "Special Category",
  },
  {
    slug: "division",
    table: "bd_divisions",
    key: "division",
    columns: metadata,
    label: "division",
  },
  {
    slug: "district",
    table: "bd_districts",
    key: "district",
    columns: locationFields,
    label: "district",
  },
  {
    slug: "upazila",
    table: "bd_upazilas",
    key: "upazila",
    columns: locationFields,
    label: "upazila",
    created: "Successfully upazila created!",
  },
  {
    slug: "bn-scroll",
    table: "bn_scrolls",
    key: "bnScroll",
    columns: "type heading end_time",
    label: "scroll",
    created: "Scroll created successfully.",
    deleted: "Scroll news",
  },
];

catalog.use(
  ["/category", "/sub-category", "/special-category", "/menu", "/menu-save"],
  roles(1),
);
catalog.get("/menu", async (req, res) => {
  const categories = await rows(
    "SELECT * FROM bn_categories WHERE status=1 AND deleted_at IS NULL ORDER BY sorting",
  );
  const subs = await rows(
    "SELECT * FROM bn_sub_categories WHERE deleted_at IS NULL AND status=1 ORDER BY sorting",
  );
  for (const category of categories)
    category.subcategories = subs.filter((s) => s.category_id === category.id);
  render(req, res, "menu-management/index", {
    categories,
    savedMenu: (await rows("SELECT * FROM menus LIMIT 1"))[0],
  });
});
catalog.post("/menu-save", async (req, res) => {
  const data = fields(req.body, "menuItems");
  if (!data.menuItems)
    return invalid(req, res, "/dashboard/menu", validate(data, ["menuItems"]));
  await transaction(async (connection) => {
    const [first] = await rows(
      "SELECT id FROM menus LIMIT 1 FOR UPDATE",
      [],
      connection,
    );
    await save(connection, "menus", data, first?.id);
  });
  return redirect(req, res, "/dashboard/menu", {
    message: "Menu updated successfully.",
  });
});

catalog.get(["/division", "/district", "/upazila"], async (req, res) => {
  const slug = req.path.split("/")[1];
  const divisions = await rows(
    "SELECT * FROM bd_divisions" +
      (slug === "division" ? " WHERE name <> 'NONE'" : ""),
  );
  let districts = await rows("SELECT * FROM bd_districts");
  for (const division of divisions)
    division.districts = districts.filter((d) => d.division_id === division.id);
  const allDistricts = districts.filter(
    (d) => d.division_id == req.query.division_id,
  );
  if (slug === "upazila") {
    const search = "%" + (req.query.upazila || "") + "%";
    const places = await rows(
      "SELECT * FROM bd_upazilas WHERE name LIKE ? OR name_bn LIKE ? OR alias LIKE ?",
      [search, search, search],
    );
    for (const district of districts) {
      district.division = divisions.find((d) => d.id === district.division_id);
      district.upazilas = places.filter((u) => u.district_id === district.id);
    }
    districts = districts.filter(
      (d) =>
        d.upazilas.length &&
        (!req.query.district_id || d.id == req.query.district_id) &&
        (!req.query.division_id || d.division_id == req.query.division_id),
    );
  }
  render(req, res, slug + "/index", { divisions, districts, allDistricts });
});
catalog.get("/special-category", async (req, res) => {
  render(req, res, "special-category/index", {
    specialCategories: await rows(
      "SELECT * FROM bn_special_categories WHERE deleted_at IS NULL",
    ),
  });
});

for (const resource of resources) {
  const { slug, table, key, columns, label } = resource;
  const path = "/" + slug;
  const url = "/dashboard" + path;
  const scroll = slug === "bn-scroll";
  const restricted = ["division", "district"].includes(slug);
  const filter = resource.deleted ? " AND deleted_at IS NULL" : "";
  const updated = scroll
    ? "Scroll updated successfully."
    : "Successfully " + label + " information updated!";
  if (scroll || slug === "category" || slug === "sub-category") {
    catalog.get(path, async (req, res) => {
      let where = " WHERE deleted_at IS NULL";
      const params = [table];
      if (!scroll && req.query.search) {
        where += " AND (name LIKE ? OR alias LIKE ?)";
        const term = "%" + req.query.search + "%";
        params.push(term, term);
      }
      const [count] = await rows(
        "SELECT COUNT(*) total FROM ??" + where,
        params,
      );
      const pager = pagination(req, count.total, 30);
      const items = await rows(
        "SELECT * FROM ??" +
          where +
          " ORDER BY id " +
          (scroll ? "DESC" : "ASC") +
          " LIMIT 30 OFFSET ?",
        [...params, pager.offset],
      );
      if (scroll) {
        const users = await rows(
          "SELECT id,name FROM users WHERE deleted_at IS NULL",
        );
        for (const item of items) {
          item.creator = users.find((u) => u.id === item.created_by);
          item.updater = users.find((u) => u.id === item.updated_by);
          item.type_label = item.type === 1 ? "General Scroll" : "Breaking";
        }
      } else if (slug === "sub-category") {
        const parents = await rows(
          "SELECT id,name FROM bn_categories WHERE deleted_at IS NULL",
        );
        for (const item of items)
          item.category = parents.find((c) => c.id === item.category_id);
      }
      const list = scroll
        ? "bnScrolls"
        : slug === "category"
          ? "categories"
          : "subCategories";
      render(req, res, slug + "/index", { [list]: items, pager });
    });
  }

  catalog.get([path + "/create", path + "/:id/edit"], async (req, res) => {
    const id = req.params.id;
    if (!id && restricted) return res.sendStatus(403);
    const data: Record<string, unknown> = {};
    if (id) {
      const [record] = await rows("SELECT * FROM ?? WHERE id=?" + filter, [
        table,
        id,
      ]);
      if (!record) return res.sendStatus(404);
      data[key] = record;
      if (slug === "district")
        [record.division] = await rows(
          "SELECT * FROM bd_divisions WHERE id=?",
          [record.division_id],
        );
      if (slug === "upazila") {
        [record.district] = await rows(
          "SELECT * FROM bd_districts WHERE id=?",
          [record.district_id],
        );
        if (record.district)
          [record.district.division] = await rows(
            "SELECT * FROM bd_divisions WHERE id=?",
            [record.district.division_id],
          );
      }
    } else if (slug === "upazila") {
      data.divisions = await rows("SELECT * FROM bd_divisions");
      data.districts = await rows("SELECT * FROM bd_districts");
    }
    if (slug === "sub-category")
      data.categories = await rows(
        "SELECT * FROM bn_categories WHERE status=1 AND deleted_at IS NULL",
      );
    render(req, res, slug + (id ? "/edit" : "/create"), data);
  });
  catalog.get(path + "/:id", (_req, res) => res.send(""));
  catalog.delete(path + "/:id", async (req, res) => {
    if (!resource.deleted) return res.sendStatus(403);
    const change = scroll ? "" : "status=2,";
    const time = now();
    await rows(
      "UPDATE ?? SET " +
        change +
        "deleted_at=?,updated_at=? WHERE id=? AND deleted_at IS NULL",
      [table, time, time, req.params.id],
    );
    return redirect(req, res, url, {
      message: resource.deleted + " has been deleted from this system!",
    });
  });

  const write: import("express").RequestHandler = async (req, res) => {
    const id = Number(req.params.id);
    if (req.params.id && (!Number.isSafeInteger(id) || id <= 0))
      return res.sendStatus(404);
    if (!id && restricted) return res.sendStatus(403);
    const newPlace = slug === "upazila" && !id;
    const data = fields(
      req.body,
      newPlace ? "district_id " + columns : columns,
    );
    if (slug === "division") data.meta_keywords ??= "";
    if (slug === "category" || slug === "special-category") data.sorting ??= 0;
    const required = scroll
      ? ["type", "heading"]
      : newPlace
        ? ["district_id", "name"]
        : slug === "sub-category"
          ? ["category_id", "name"]
          : slug.includes("category")
            ? ["name"]
            : [];
    const errors = validate(data, required);
    const files = (req.files as Express.Multer.File[]) || [];
    const images =
      slug === "special-category"
        ? ["image_icon", "image_menu", "image_cover_home", "image_cover_inner"]
        : scroll
          ? []
          : ["photo"];
    Object.assign(errors, await imageErrors(files, images));
    if (
      newPlace &&
      !(
        await rows("SELECT id FROM bd_districts WHERE id=?", [data.district_id])
      ).length
    )
      errors.district_id = "The selected district id is invalid.";
    if (scroll) {
      if (!["1", "2"].includes(String(data.type)))
        errors.type = "The selected type is invalid.";
      if (String(data.heading).length > 255)
        errors.heading =
          "The heading field must not be greater than 255 characters.";
      if (data.end_time) {
        const time = DateTime.fromISO(String(data.end_time).replace(" ", "T"), {
          zone,
        });
        if (!time.isValid)
          errors.end_time = "The end time field must be a valid date.";
        else data.end_time = time.toFormat("yyyy-MM-dd HH:mm:ss");
      }
      data.created_by = res.locals.user.id;
    }
    if (Object.keys(errors).length)
      return invalid(
        req,
        res,
        url + (id ? "/" + id + "/edit" : "/create"),
        errors,
      );
    const saved = await transaction(async (connection, uploads) => {
      const previous = id
        ? (
            await rows(
              "SELECT * FROM ?? WHERE id=?" + filter + " FOR UPDATE",
              [table, id],
              connection,
            )
          )[0]
        : undefined;
      if (id && !previous) return false;
      await uploads(data, files, previous);
      const savedId = await save(connection, table, data, id);
      if (!id && slug === "category") {
        for (const type of ["category_home", "category_inner"]) {
          await save(connection, "bn_manage_positions", {
            position_type: type,
            position_type_id: savedId,
          });
        }
      }
      return true;
    });
    if (!saved) return res.sendStatus(404);
    const page =
      id && req.body.page && ["category", "sub-category"].includes(slug)
        ? "?page=" + encodeURIComponent(req.body.page)
        : "";
    return redirect(req, res, url + page, {
      message: id ? updated : (resource.created ?? updated),
    });
  };
  catalog.post(path, write);
  catalog.put(path + "/:id", write);
  catalog.patch(path + "/:id", write);
}
