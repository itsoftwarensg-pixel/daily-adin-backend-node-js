import { Router, RequestHandler } from "express";
import bcrypt from "bcryptjs";
import isEmail from "validator/lib/isEmail";
import path from "node:path";
import { required } from "./database";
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

export const management = Router();
// The editorial tag lookup is available to all authenticated editors.
management.get("/tag/search", (_req, _res, next) => next("router"));
export const protectedEmails = required("PROTECTED_EMAILS")
  .toLowerCase()
  .split(",")
  .map((email) => email.trim());
const isProtected = (email: string) =>
  protectedEmails.includes(email.toLowerCase());
const denied = {
  error: "Please contact your system admin! The user can not be updated.",
};
management.use("/user", roles(1));
management.use(["/writer", "/tag"], roles(1, 6));

function passwordError(body: Record<string, string>) {
  if (typeof body.password !== "string" || !body.password)
    return "The password field is required.";
  if (body.password !== body.password_confirmation)
    return "The password field confirmation does not match.";
  if ([...body.password].length < 6)
    return "The password field must be at least 6 characters.";
}
const hash = async (password: string) =>
  (await bcrypt.hash(password, 12)).replace(/^\$2b\$/, "$2y$");
const signOut = (req: import("express").Request) =>
  new Promise<void>((resolve, reject) =>
    req.session.regenerate((error) => (error ? reject(error) : resolve())),
  );

management.get(
  ["/profile", "/change-password", "/change-photo", "/edit-profile"],
  (req, res) => {
    render(
      req,
      res,
      "profile/" + (req.path === "/profile" ? "index" : req.path.slice(1)),
      {},
    );
  },
);
management.post(
  ["/edit-profile", "/change-photo", "/change-password"],
  async (req, res) => {
    const user = res.locals.user;
    const data = fields(
      req.body,
      req.path === "/edit-profile" ? "name phone" : "name",
    );
    const errors: Record<string, string> = {};
    const files = (req.files as Express.Multer.File[]) || [];
    let message = "You update your profile information successfully.";
    if (req.path === "/change-password") {
      const issue = passwordError(req.body);
      if (issue) errors.password = issue;
      if (req.body.password === req.body.current_password)
        errors.password =
          "New password must be different from current password.";
      const [record] = await rows("SELECT password FROM users WHERE id=?", [
        user.id,
      ]);
      if (
        typeof req.body.current_password !== "string" ||
        !(await bcrypt.compare(req.body.current_password, record.password))
      )
        errors.current_password = "Current password is incorrect.";
      if (Object.keys(errors).length)
        return invalid(req, res, "/dashboard/change-password", errors);
      const result = await rows(
        "UPDATE users SET password=?, updated_at=? WHERE id=? AND password=?",
        [await hash(req.body.password), now(), user.id, record.password],
      );
      if (!("affectedRows" in result && result.affectedRows))
        return res.sendStatus(409);
      await signOut(req);
      return redirect(req, res, "/admin", {
        message: "You changed your password successfully. Please login again.",
      });
    }
    if (req.path === "/change-photo") {
      delete data.name;
      if (!files.length) errors.photo = "The photo field is required.";
      Object.assign(errors, await imageErrors(files, ["photo"]));
      message = "You changed your photo successfully.";
    } else Object.assign(errors, validate(data, ["name", "phone"]));
    if (Object.keys(errors).length)
      return invalid(req, res, "/dashboard" + req.path, errors);
    await transaction(async (c, uploads) => {
      if (req.path === "/change-photo") {
        const [previous] = await rows(
          "SELECT photo FROM users WHERE id=? FOR UPDATE",
          [user.id],
          c,
        );
        await uploads(data, files, previous);
      }
      await save(c, "users", data, user.id);
    });
    return redirect(req, res, "/dashboard/profile", { message });
  },
);

management.post("/user/:id/restore", async (req, res) => {
  const [account] = await rows(
    "SELECT email FROM users WHERE id=? AND deleted_at IS NOT NULL",
    [req.params.id],
  );
  if (!account || isProtected(account.email))
    return redirect(req, res, "/dashboard/user", {
      error: "Invalid user. No user found",
    });
  await rows("UPDATE users SET deleted_at=NULL,updated_at=? WHERE id=?", [
    now(),
    req.params.id,
  ]);
  return redirect(req, res, "/dashboard/user", {
    message: "User has been restored from this system!",
  });
});
management.get("/user/:id/change-password", async (req, res) => {
  const [account] = await rows(
    "SELECT email FROM users WHERE id=? AND deleted_at IS NULL",
    [req.params.id],
  );
  if (!account || isProtected(account.email))
    return redirect(req, res, "/dashboard/user", denied);
  // Laravel references a missing template. Its existing edit form has both password fields.
  res.redirect("/dashboard/user/" + Number(req.params.id) + "/edit");
});
management.post("/user/:id/change-password", async (req, res) => {
  const [account] = await rows(
    "SELECT email FROM users WHERE id=? AND deleted_at IS NULL",
    [req.params.id],
  );
  if (!account) return res.sendStatus(404);
  if (isProtected(account.email))
    return redirect(req, res, "/dashboard/user", {
      error: "This protected account password cannot be changed here.",
    });
  const issue = passwordError(req.body);
  if (issue)
    return invalid(
      req,
      res,
      "/dashboard/user/" + Number(req.params.id) + "/edit",
      { password: issue },
    );
  await rows(
    "UPDATE users SET password=?,updated_at=? WHERE id=? AND email=?",
    [await hash(req.body.password), now(), req.params.id, account.email],
  );
  return redirect(req, res, "/dashboard/user", {
    message: "Password has been changed for the User",
  });
});

const definitions = [
  {
    slug: "user",
    table: "users",
    list: "users",
    key: "subject",
    columns: "name email phone role_id status",
    required: ["name", "email", "role_id"],
    search: ["name", "email"],
    image: "photo",
    size: 15,
    created: "New user added!",
    updated: "Successfully user information updated!",
    deleted: "User",
  },
  {
    slug: "writer",
    table: "writers",
    list: "writers",
    key: "writer",
    columns: "name alias title description status",
    required: ["name", "alias"],
    search: ["name", "alias", "title"],
    image: "photo",
    size: 30,
    created: "New writer added!",
    updated: "Successfully writer information updated!",
    deleted: "Writer",
  },
  {
    slug: "tag",
    table: "tags",
    list: "tags",
    key: "tag",
    columns:
      "name alias description meta_title meta_keywords meta_description sorting status",
    required: ["name"],
    search: ["name", "alias"],
    image: "image",
    size: 100,
    created: "Successfully new tag information created!",
    updated: "Successfully tag information updated!",
    deleted: "Tag",
  },
  {
    slug: "photo-category",
    table: "photo_categories",
    list: "categories",
    key: "category",
    columns: "name slug description status",
    required: ["name"],
    image: "image",
    size: 15,
    created: "Category created successfully.",
    updated: "successfully Category information updated!",
    deleted: "Photo category",
  },
  {
    slug: "photo-album",
    table: "photo_albums",
    list: "photoAlbums",
    key: "photoAlbum",
    columns: "name photo_category_id photographer_name description status",
    required: ["name", "photo_category_id"],
    image: "image",
    size: 15,
    created: "Photo album created successfully!",
    updated: "Photo album updated successfully!",
  },
  {
    slug: "video",
    table: "videos",
    list: "videos",
    key: "video",
    columns: "title description video_category_id video_type status",
    required: [],
    size: 15,
    created: "New video added!",
    updated: "Successfully video information updated!",
    deleted: "Video",
  },
  {
    slug: "media-file",
    table: "media_files",
    list: "mediaFiles",
    key: "mediaFile",
    columns: "type",
    required: [],
    size: 15,
    created: "Successfully new file uploaded!",
  },
];

async function validMedia(file: Express.Multer.File) {
  const ext = path.extname(file.originalname).slice(1).toLowerCase();
  if (
    ![
      "doc",
      "docx",
      "pdf",
      "jpg",
      "jpeg",
      "png",
      "webp",
      "mp3",
      "mp4",
      "xls",
      "xlsx",
    ].includes(ext)
  )
    return false;
  const { fileTypeFromBuffer } = await import("file-type");
  const type = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
  return (
    type?.ext === (ext === "jpeg" ? "jpg" : ext) ||
    (type?.ext === "cfb" && ["doc", "xls"].includes(ext))
  );
}

for (const resource of definitions) {
  const { slug, table, list, key, columns, size } = resource;
  const route = "/" + slug;
  const url = "/dashboard" + route;
  const album = slug === "photo-album";
  const account = slug === "user";
  const media = slug === "media-file";
  const scope = slug === "tag" ? "" : " AND deleted_at IS NULL";
  management.get(route, async (req, res) => {
    const args: unknown[] = [table];
    let where = " WHERE 1" + (account ? "" : scope);
    if (account) {
      where +=
        " AND email NOT IN (?) AND role_id IN (SELECT id FROM roles WHERE status=1 AND deleted_at IS NULL)";
      args.push(protectedEmails);
    }
    if (resource.search && req.query.search) {
      where +=
        " AND (" +
        resource.search.map((column) => column + " LIKE ?").join(" OR ") +
        ")";
      args.push(...resource.search.map(() => "%" + req.query.search + "%"));
    }
    const [count] = await rows("SELECT COUNT(*) total FROM ??" + where, args);
    const pager = pagination(req, count.total, size);
    const order = account
      ? ""
      : slug === "photo-category"
        ? " ORDER BY created_at DESC"
        : " ORDER BY id DESC";
    const items = await rows(
      "SELECT * FROM ??" + where + order + " LIMIT ? OFFSET ?",
      [...args, size, pager.offset],
    );
    if (account || album) {
      const related = await rows(
        "SELECT id,name FROM ?? WHERE deleted_at IS NULL",
        [account ? "roles" : "photo_categories"],
      );
      for (const item of items) {
        if (account) item.role = related.find((r) => r.id === item.role_id);
        else
          item.category = related.find((r) => r.id === item.photo_category_id);
      }
    }
    render(req, res, slug + "/index", { [list]: items, pager });
  });
  management.get(
    media ? [route + "/create"] : [route + "/create", route + "/:id/edit"],
    async (req, res) => {
      const id = req.params.id;
      const data: Record<string, unknown> = {};
      if (id) {
        const [record] = await rows("SELECT * FROM ?? WHERE id=?" + scope, [
          table,
          id,
        ]);
        if (!record) return res.sendStatus(404);
        if (account && isProtected(record.email))
          return redirect(req, res, url, denied);
        if (album)
          record.contents = await rows(
            "SELECT * FROM photos WHERE photo_album_id=?",
            [id],
          );
        data[key] = record;
        data.oldContents = record.contents;
      }
      if (account)
        data.roles = await rows(
          "SELECT * FROM roles WHERE deleted_at IS NULL AND status=1 ORDER BY id",
            // Includes Admin (role_id 1) so admins can be created.
        );
      if (album)
        data.photoCategories = await rows(
          "SELECT * FROM photo_categories WHERE status=1 AND deleted_at IS NULL",
        );
      render(req, res, slug + (id ? "/edit" : "/create"), data);
    },
  );

  const write: RequestHandler = async (req, res) => {
    const id = Number(req.params.id);
    if (req.params.id && (!Number.isSafeInteger(id) || id <= 0))
      return res.sendStatus(404);
    const body = req.body;
    const data = fields(body, columns);
    const files = (req.files as Express.Multer.File[]) || [];
    const errors = validate(data, resource.required);
    if (!id && ["user", "video", "photo-category"].includes(slug))
      delete data.status;
    else if (columns.includes("status") && !data.status) {
      if (id && (account || slug === "writer"))
        errors.status = "The status field is required.";
      else data.status = 1;
    }
    if (media) {
      const file = files[0];
      if (
        files.length !== 1 ||
        file?.fieldname !== "file" ||
        !(await validMedia(file))
      )
        errors.file = "Please select a valid file.";
      else data.type = path.extname(file.originalname).slice(1);
    } else {
      const allowed = resource.image ? [resource.image] : [];
      if (album)
        allowed.push(
          ...files
            .filter((f) => /^contents\[\d+\]\[image\]$/.test(f.fieldname))
            .map((f) => f.fieldname),
        );
      Object.assign(errors, await imageErrors(files, allowed));
    }
    if (account) {
      if (!isEmail(String(data.email)))
        errors.email = "The email field must be a valid email address.";
      if (
        isProtected(String(data.email)) ||
        (
          await rows("SELECT id FROM users WHERE email=? AND id<>?", [
            data.email,
            id || 0,
          ])
        ).length
      )
        errors.email = "The email has already been taken.";
      if (
        !(
          await rows(
            "SELECT id FROM roles WHERE status=1 AND id=? AND deleted_at IS NULL",
            [data.role_id],
          )
        ).length
      )
        errors.role_id = "The selected role id is invalid.";
      data.phone ??= "";
      if (!id || body.password) {
        const issue = passwordError(body);
        if (issue) errors.password = issue;
        else data.password = await hash(body.password);
      }
    }
    if (slug === "video") {
      const input = String(body.youtube_url || body.embed_code || "").trim();
      const videoId = /^[\w-]{11}$/.test(input)
        ? input
        : input.match(
            /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:.*[?&]v=|embed\/|shorts\/|live\/))([\w-]{11})/i,
          )?.[1];
      if (!videoId)
        errors.youtube_url =
          "Enter a valid YouTube link, video ID, or embed code.";
      else data.embed_code = videoId;
      if (
        data.video_category_id &&
        !["1", "2", "3"].includes(String(data.video_category_id))
      )
        errors.video_category_id = "The selected video category id is invalid.";
    }
    if (slug === "tag") {
      data.sorting ??= 1;
      if (
        (
          await rows("SELECT id FROM tags WHERE name=? AND id<>?", [
            data.name,
            id || 0,
          ])
        ).length
      )
        errors.name = "The name has already been taken.";
    }
    if (
      slug === "photo-category" &&
      data.slug &&
      (
        await rows("SELECT id FROM photo_categories WHERE slug=? AND id<>?", [
          data.slug,
          id || 0,
        ])
      ).length
    )
      errors.slug = "The slug has already been taken.";
    const contents = Object.entries<Record<string, string>>(
      body.contents ?? {},
    );
    if (album) {
      if (!contents.length)
        errors.contents = "Please add at least one content item below.";
      if (!id && !files.some((f) => f.fieldname === "image"))
        errors.image = "The main image is required.";
      for (const [index, item] of contents) {
        if (!item?.caption?.trim())
          errors["contents." + index + ".caption"] = "The caption is required.";
        if (
          !id &&
          !files.some((f) => f.fieldname === "contents[" + index + "][image]")
        )
          errors["contents." + index + ".image"] = "The image is required.";
      }
      for (const file of files)
        if (file.size > 300 * 1024)
          errors[file.fieldname.replace(/\[(\w+)\]/g, ".$1")] =
            "The image must not be greater than 300 kilobytes.";
    }
    if (Object.keys(errors).length)
      return invalid(
        req,
        res,
        url + (id ? "/" + id + "/edit" : "/create"),
        errors,
      );
    const result = await transaction(async (c, uploads) => {
      const previous = id
        ? (
            await rows(
              "SELECT * FROM ?? WHERE id=?" + scope + " FOR UPDATE",
              [table, id],
              c,
            )
          )[0]
        : undefined;
      if (id && !previous) return "missing";
      if (account && previous && isProtected(previous.email))
        return "protected";
      const main = media
        ? [{ ...files[0], fieldname: "path" }]
        : files.filter((f) => f.fieldname === resource.image);
      await uploads(data, main, previous);
      const saved = await save(c, table, data, id);
      if (album) {
        const existing = await rows(
          "SELECT * FROM photos WHERE photo_album_id=? FOR UPDATE",
          [saved],
          c,
        );
        const kept = new Set<number>();
        for (const [index, item] of contents) {
          const old = existing.find((photo) => photo.id == item.id);
          if (old) kept.add(old.id);
          const photo = fields(
            item,
            "caption photographer show_at_home photo_of_the_day",
          );
          photo.photo_album_id = saved;
          photo.show_at_home ??= 2;
          photo.photo_of_the_day ??= 2;
          const images = files
            .filter((f) => f.fieldname === "contents[" + index + "][image]")
            .map((f) => ({ ...f, fieldname: "image" }));
          await uploads(photo, images, old);
          await save(c, "photos", photo, old?.id);
        }
        for (const photo of existing)
          if (!kept.has(photo.id))
            await c.execute(
              "DELETE FROM photos WHERE id=? AND photo_album_id=?",
              [photo.id, saved],
            );
      }
      return "ok";
    });
    if (result === "missing") return res.sendStatus(404);
    if (result === "protected") return redirect(req, res, url, denied);
    if (account && id === res.locals.user.id) {
      await signOut(req);
      return redirect(req, res, "/admin", { error: "Please login again." });
    }
    return redirect(req, res, url, {
      message: id ? resource.updated! : resource.created,
    });
  };
  management.post(route, write);
  if (media) continue;
  management
    .route(route + "/:id")
    .get((_req, res) => res.send(""))
    .put(write)
    .patch(write)
    .delete(async (req, res) => {
      if (album) return res.send("");
      if (["writer", "video"].includes(slug) && res.locals.user.role_id !== 1)
        return res.redirect(url);
      const result = await transaction(async (c) => {
        const [record] = await rows(
          "SELECT * FROM ?? WHERE id=?" + scope + " FOR UPDATE",
          [table, req.params.id],
          c,
        );
        if (!record) return "missing";
        if (account && isProtected(record.email)) return "protected";
        if (slug === "tag")
          await c.execute("DELETE FROM tags WHERE id=?", [record.id]);
        else await save(c, table, { status: 2, deleted_at: now() }, record.id);
        return "ok";
      });
      if (result === "missing") return res.sendStatus(404);
      if (result === "protected") return redirect(req, res, url, denied);
      return redirect(req, res, url, {
        message: resource.deleted + " has been deleted from this system!",
      });
    });
}
