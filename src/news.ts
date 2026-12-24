import { Router, RequestHandler } from "express";
import { decode } from "html-entities";
import { RowDataPacket } from "mysql2";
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
  bangla,
  storeImage,
} from "./editorial";
import {
  cleanHtml,
  history,
  positions,
  refresh,
  syncPositions,
  syncTags,
  unlocked,
} from "./publishing";

export const news = Router();
const path = "/bn-content";
const url = "/dashboard" + path;
const categories = () =>
  rows("SELECT * FROM bn_categories WHERE status=1 AND deleted_at IS NULL");
const articleSql =
  "SELECT * FROM bn_contents WHERE id=? AND deleted_at IS NULL";
const tagSql =
  "SELECT t.id,t.name,p.bn_content_id FROM bn_content_tag p JOIN tags t ON t.id=p.tag_id WHERE p.bn_content_id IN (?)";

news.get("/tag/search", async (req, res) => {
  const query = req.query.q;
  res.json(
    await rows(
      "SELECT id,name FROM tags WHERE status=1" +
        (query ? " AND name LIKE ?" : "") +
        " ORDER BY name",
      query ? ["%" + query + "%"] : [],
    ),
  );
});
news.get("/get-subcategories", async (req, res) => {
  res.json(
    await rows(
      "SELECT s.id,s.name FROM bn_sub_categories s JOIN bn_categories c ON s.category_id=c.id WHERE c.deleted_at IS NULL AND s.deleted_at IS NULL AND s.status=1 AND c.id=?",
      [req.query.category_id],
    ),
  );
});
news.get("/get-upazilas", async (req, res) => {
  res.json(
    await rows("SELECT id,name,name_bn FROM bd_upazilas WHERE district_id=?", [
      req.query.district_id,
    ]),
  );
});

news.post(path + "/cke-upload", async (req, res) => {
  const file = (req.files as Express.Multer.File[])?.find(
    (item) => item.fieldname === "upload",
  );
  if (!file) return res.send("");
  const json = (req.body.responseType ?? req.query.responseType) === "json";
  const callback =
    Number(req.query.CKEditorFuncNum ?? req.body.CKEditorFuncNum) || 0;
  const valid =
    file && !Object.keys(await imageErrors([file], ["upload"])).length;
  const fileName = valid ? await storeImage(file) : "";
  const link = valid ? process.env.APP_URL + "/uploads/" + fileName : "";
  const message = valid ? "" : "Invalid image upload.";
  if (json)
    return res.json(
      valid
        ? { uploaded: 1, fileName, url: link }
        : { uploaded: 0, error: { message } },
    );
  res.send(
    "<script type='text/javascript'>window.parent.CKEDITOR.tools.callFunction(" +
      callback +
      ", '" +
      link +
      "', '" +
      message +
      "');</script>",
  );
});

news.get([path, path + "/uneditable-list"], async (req, res) => {
  const locked = req.path.includes("uneditable-list");
  const { type, text, category_id, show_content } = req.query;
  const conditions = ["deleted_at IS NULL"];
  const params: unknown[] = [];
  if (locked) conditions.push("editable=2");
  if (text && type === "1" && Number.isFinite(Number(text))) {
    conditions.push("id=?");
    params.push(text);
  }
  if (text && (type === "2" || type === "3")) {
    conditions.push(
      type === "2"
        ? "(heading LIKE ? OR content_details LIKE ?)"
        : "(writer_id=? OR writers LIKE ?)",
    );
    params.push(type === "2" ? "%" + text + "%" : text, "%" + text + "%");
  }
  if (category_id) {
    conditions.push(
      locked
        ? "category_id=?"
        : "(category_id=? OR FIND_IN_SET(?,secondary_category_ids))",
    );
    params.push(category_id);
    if (!locked) params.push(category_id);
  }
  if (!locked && show_content) {
    conditions.push("show_content=?");
    params.push(show_content);
  }
  const from = " FROM bn_contents WHERE " + conditions.join(" AND ");
  const [count] = await rows("SELECT COUNT(*) total" + from, params);
  const pager = pagination(req, count.total, 10);
  const list = await rows(
    "SELECT *" + from + " ORDER BY created_at DESC LIMIT 10 OFFSET ?",
    [...params, pager.offset],
  );
  const active = await categories();
  if (list.length) {
    const ids = list.map((row) => row.id);
    const [tags, hits, users, writers, subcategories, allCategories] =
      await Promise.all([
        rows(tagSql, [ids]),
        rows("SELECT * FROM bn_total_hits WHERE bn_content_id IN (?)", [ids]),
        rows("SELECT id,name FROM users WHERE deleted_at IS NULL"),
        rows(
          "SELECT id,name FROM writers WHERE deleted_at IS NULL AND id IN (?)",
          [list.map((c) => c.writer_id)],
        ),
        rows("SELECT id,name FROM bn_sub_categories WHERE deleted_at IS NULL"),
        rows(
          "SELECT id,name,alias FROM bn_categories WHERE deleted_at IS NULL",
        ),
      ]);
    for (const item of list) {
      item.tags = tags.filter((t) => t.bn_content_id == item.id);
      item.category = allCategories.find((c) => c.id == item.category_id);
      item.secondary_categories = String(item.secondary_category_ids ?? "")
        .split(",")
        .map((id) => active.find((c) => c.id == id))
        .filter(Boolean);
      item.subCategory = subcategories.find(
        (c) => c.id == item.sub_category_id,
      );
      item.writer = writers.find((w) => w.id == item.writer_id);
      item.creator = users.find((u) => u.id == item.created_by);
      item.updater = users.find((u) => u.id == item.updated_by);
      item.editingBy = users.find((u) => u.id == item.editing_by_id);
      item.totalHits = hits.find((h) => h.bn_content_id == item.id);
      item.content_details_word_count =
        decode(item.content_details.replace(/<[^>]*>/g, "")).match(/\p{L}+/gu)
          ?.length ?? 0;
    }
  }
  render(req, res, locked ? "bn-content/uneditable" : "bn-content/index", {
    pager,
    bnContents: list,
    categories: active,
  });
});

news.get([path + "/create", path + "/:id/edit"], async (req, res) => {
  const id = Number(req.params.id);
  const user = res.locals.user;
  const [active, specialCategories, writers, districts] = await Promise.all([
    categories(),
    rows(
      "SELECT * FROM bn_special_categories WHERE deleted_at IS NULL AND status=1",
    ),
    rows("SELECT * FROM writers WHERE deleted_at IS NULL"),
    rows("SELECT * FROM bd_districts"),
  ]);
  const data = { categories: active, specialCategories, writers, districts };
  if (!req.params.id) return render(req, res, "bn-content/create", data);
  const article = await transaction(async (connection) => {
    const [item] = await rows(articleSql + " FOR UPDATE", [id], connection);
    if (!item) return;
    if (item.editable == 2 && item.editing_by_id != user.id) return item;
    await save(
      connection,
      "bn_contents",
      {
        editable: 2,
        editing_by: user.name,
        editing_by_id: user.id,
        editing_started_at: now(),
      },
      id,
    );
    return item;
  });
  if (!article) return res.sendStatus(404);
  if (article.editable == 2 && article.editing_by_id != user.id)
    return redirect(req, res, url, {
      message:
        "The content " +
        id +
        " is currently being edited by " +
        (article.editing_by || "another user") +
        ". Please try again later.",
    });
  article.tags = (await rows(tagSql, [[id]])).map(({ id, name }) => ({
    id,
    name,
  }));
  render(req, res, "bn-content/edit", {
    ...data,
    bnContent: article,
    ...(await positions(article.category_id, id)),
    secondaryCategoryIds: article.secondary_category_ids?.split(",") ?? [],
    subCategories: await rows(
      "SELECT * FROM bn_sub_categories WHERE deleted_at IS NULL AND status=1 AND category_id=?",
      [article.category_id],
    ),
    upazilas: await rows("SELECT * FROM bd_upazilas WHERE district_id=?", [
      article.district_id,
    ]),
  });
});

news.post(
  [path + "/:id/cancel", path + "/:id/cancel-editable"],
  async (req, res) => {
    const user = res.locals.user;
    const result = await transaction(async (connection) => {
      const [article] = await rows(
        articleSql + " FOR UPDATE",
        [req.params.id],
        connection,
      );
      if (!article) return;
      if (
        article.editable == 2 &&
        article.editing_by_id != user.id &&
        user.role_id != 1
      )
        return {
          error: "Only the active editor or an Admin can release this lock.",
        };
      await save(connection, "bn_contents", { ...unlocked }, article.id);
      return { message: "Cancelled content editing!" };
    });
    if (!result) return res.sendStatus(404);
    return redirect(
      req,
      res,
      url + (req.path.endsWith("editable") ? "/uneditable-list" : ""),
      result.error ? { error: result.error } : { message: result.message! },
    );
  },
);

news.post(path + "/:id/toggle-status", roles(1, 2, 6), async (req, res) => {
  const status = await transaction(async (connection) => {
    const [article] = await rows(
      articleSql + " FOR UPDATE",
      [req.params.id],
      connection,
    );
    if (!article) return;
    const data = { show_content: article.show_content == 1 ? 2 : 1 };
    await save(connection, "bn_contents", data, article.id);
    await history(connection, article.id, res.locals.user.id, data, article);
    return data.show_content;
  });
  if (!status) return res.sendStatus(404);
  await refresh(Number(req.params.id));
  res.json({ success: true, show_content: status });
});

news.get(
  [path + "/:id/history", path + "/:id/summary"],
  roles(1),
  async (req, res) => {
    const [article] = await rows(articleSql, [req.params.id]);
    if (!article) return res.sendStatus(404);
    const users = await rows(
      "SELECT id,name FROM users WHERE deleted_at IS NULL",
    );
    article.creator = users.find((u) => u.id == article.created_by);
    const histories = await rows(
      "SELECT * FROM bn_content_histories WHERE bn_content_id=? ORDER BY created_at DESC",
      [article.id],
    );
    const created = (row: RowDataPacket) =>
      ["insert", "store", "create"].includes(row.action);
    const hasCreateAction = histories.some(created);
    for (const row of histories) {
      row.user = users.find((u) => u.id == row.user_id);
      if (typeof row.changes === "string")
        row.changes = JSON.parse(row.changes);
    }
    if (req.path.endsWith("summary")) {
      const items = histories.map((row) => ({
        time: bangla(row.created_at),
        updated_by: created(row) ? "--" : (row.user?.name ?? "N/A"),
        created_by: created(row) ? (row.user?.name ?? "N/A") : "--",
      }));
      if (!hasCreateAction)
        items.push({
          time: bangla(article.created_at),
          updated_by: "--",
          created_by: article.creator?.name ?? article.created_by ?? "N/A",
        });
      return res.json({ content_id: req.params.id, histories: items });
    }
    article.histories = histories;
    const lookup: Record<string, RowDataPacket[]> = {
      created_by: users,
      updated_by: users,
      editing_by_id: users,
    };
    const tables = {
      secondary_category_ids: "bn_categories",
      category_id: "bn_categories",
      sub_category_id: "bn_sub_categories",
      special_category_id: "bn_special_categories",
      writer_id: "writers",
      district_id: "bd_districts",
      upazila_id: "bd_upazilas",
      tag_ids: "tags",
      TagIDs: "tags",
    };
    for (const [field, table] of Object.entries(tables)) {
      const ids = histories
        .flatMap((h) =>
          Object.values(h.changes?.[field] ?? {}).flatMap((v) =>
            String(v).split(","),
          ),
        )
        .filter((v) => /^\d+$/.test(v));
      if (ids.length)
        lookup[field] = await rows("SELECT id,name FROM ?? WHERE id IN (?)", [
          table,
          ids,
        ]);
    }
    function resolveValue(field: string, value: unknown) {
      if (value == null || value === "") return "(Empty)";
      if (!Object.hasOwn(lookup, field))
        return typeof value === "object" ? JSON.stringify(value) : value;
      const prefix = ["TagIDs", "tag_ids", "secondary_category_ids"].includes(
        field,
      )
        ? "#"
        : ["created_by", "updated_by", "editing_by_id"].includes(field)
          ? "User ID: "
          : "ID: ";
      return String(value)
        .split(",")
        .map((id) => lookup[field].find((r) => r.id == id)?.name ?? prefix + id)
        .join(", ");
    }
    render(req, res, "bn-content/history", {
      bnContent: article,
      hasCreateAction,
      resolveValue,
    });
  },
);
const writeArticle: RequestHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (req.params.id && (!Number.isSafeInteger(id) || id <= 0))
    return res.sendStatus(404);
  const user = res.locals.user;
  const data = fields(
    req.body,
    "category_id category_home_position category_inner_position sub_category_id special_category_id special_category_position district_id upazila_id sub_heading heading writer_id writers initial meta_title meta_keywords meta_description content_brief content_details bg_image_caption sound_path video_path show_content show_in_scroll show_in_latest show_in_mobile e_paper_date",
  );
  const required = ["category_id", "heading", "content_details"];
  if (id) required.push("writer_id");
  if (id && data.category_id == 51) required.push("e_paper_date");
  const errors = validate(data, required);
  const files = (req.files as Express.Multer.File[]) || [];
  Object.assign(errors, await imageErrors(files, ["bg_image_path"]));
  const references: Record<string, string> = {
    category_id: "bn_categories",
    sub_category_id: "bn_sub_categories",
    writer_id: "writers",
  };
  for (const [field, value] of Object.entries(data)) {
    if (value == null) continue;
    const name = field.replaceAll("_", " ");
    if (/(_id|_position)$|^show_/.test(field) && !/^-?\d+$/.test(String(value)))
      errors[field] = "The " + name + " field must be an integer.";
    if (field.endsWith("_position") && Number(value) < 1)
      errors[field] = "The " + name + " field must be at least 1.";
    if (
      !id &&
      references[field] &&
      !(await rows("SELECT id FROM ?? WHERE id=?", [references[field], value]))
        .length
    )
      errors[field] = "The selected " + name + " is invalid.";
  }
  for (const [field, max] of Object.entries({
    initial: 50,
    meta_title: 255,
    bg_image_caption: 255,
  })) {
    if (!id && [...String(data[field] ?? "")].length > max)
      errors[field] =
        "The " +
        field.replaceAll("_", " ") +
        " field must not be greater than " +
        max +
        " characters.";
  }
  const tags = typeof req.body.tags === "string" ? req.body.tags.trim() : "";
  if (tags && !/^\d+(,\d+)*$/.test(tags))
    errors.tags = "The selected tags are invalid.";
  const secondary = req.body.secondary_category_ids;
  if (
    secondary &&
    (!Array.isArray(secondary) ||
      secondary.some((v) => !/^\d+$/.test(String(v))))
  )
    errors.secondary_category_ids = "The selected categories are invalid.";
  if (Object.keys(errors).length)
    return invalid(
      req,
      res,
      url + (id ? "/" + id + "/edit" : "/create"),
      errors,
    );
  data.secondary_category_ids = secondary?.join(",") || null;
  data.tag_ids = tags || null;
  data.content_details = cleanHtml(String(data.content_details));
  if (data.category_id != 51) data.e_paper_date = null;
  data.updated_by = user.id;
  data.ip_address = req.ip ?? null;
  if (!id) {
    data.created_by = user.id;
    data.bg_image_path = "";
  }
  const result = await transaction(async (connection, uploads) => {
    const previous = id
      ? (await rows(articleSql + " FOR UPDATE", [id], connection))[0]
      : undefined;
    if (id && !previous) return null;
    if (previous?.editable == 2 && previous.editing_by_id != user.id)
      return "locked";
    for (const field of [
      "sub_category_id",
      "writer_id",
      "special_category_id",
      "category_home_position",
      "category_inner_position",
      "special_category_position",
      "show_content",
      "show_in_latest",
      "show_in_scroll",
      "show_in_mobile",
    ]) {
      data[field] ??= previous?.[field] ?? (field === "show_in_scroll" ? 2 : 1);
    }
    if (![1, 2, 6].includes(Number(user.role_id)))
      data.show_content = previous?.show_content ?? 2;
    await uploads(data, files, previous);
    const savedId = await save(
      connection,
      "bn_contents",
      id ? { ...data, ...unlocked } : data,
      id,
    );
    await history(connection, savedId, user.id, data, previous);
    await syncTags(connection, savedId, tags);
    await syncPositions(connection, savedId, data, previous);
    return savedId;
  });
  if (!result) return res.sendStatus(404);
  if (result === "locked")
    return redirect(req, res, url, {
      error: "This content is locked by another editor.",
    });
  await refresh(result);
  const page =
    id && req.body.page ? "?page=" + encodeURIComponent(req.body.page) : "";
  return redirect(req, res, url + page, {
    message: id
      ? "Content updated successfully"
      : "Content inserted successfully",
  });
};
news.post(path, writeArticle);
news.put(path + "/:id", writeArticle);
news.patch(path + "/:id", writeArticle);
// Laravel registers both of these resource actions with empty bodies.
news.get(path + "/:id", (_req, res) => res.send(""));
news.delete(path + "/:id", (_req, res) => res.send(""));
