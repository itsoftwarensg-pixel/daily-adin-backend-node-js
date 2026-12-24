import { Router, RequestHandler } from "express";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import {
  fields,
  roles,
  render,
  rows,
  validate,
  save,
  imageErrors,
  transaction,
  redirect,
  invalid,
} from "./editorial";
import { required } from "./database";

export const team = Router();
const folder = required("TEAM_ROOT");
const url = "/dashboard/team";
team.use(roles(1));
team.get("/", async (req, res) => {
  const departments = await rows(
    "SELECT * FROM team_departments ORDER BY sort_order,id",
  );
  const members = await rows(
    "SELECT * FROM team_members ORDER BY is_leadership DESC,sort_order,id",
  );
  for (const member of members)
    member.department = departments.find(
      (d) => d.id === member.team_department_id,
    );
  render(req, res, "team/index", {
    departments,
    members,
    title: "Manage Team | Daily Adin",
    webBase: process.env.WEB_APP_BASE_URL || "https://www.dailyadin.com",
  });
});
async function cleanup(photo?: string) {
  if (photo && /^team\/[\w-]+\.\w+$/.test(photo))
    await unlink(path.join(folder, path.basename(photo))).catch(() => {});
}
for (const section of ["departments", "members"]) {
  const department = section === "departments";
  const table = "team_" + section;
  const write: RequestHandler = async (req, res) => {
    const id = Number(req.params.id);
    if (req.params.id && (!Number.isSafeInteger(id) || id <= 0))
      return res.sendStatus(404);
    const data = fields(
      req.body,
      department
        ? "slug title sort_order"
        : "name role portrait_class_name team_department_id sort_order",
    );
    const errors = validate(
      data,
      department
        ? ["slug", "title", "sort_order"]
        : ["name", "role", "sort_order"],
    );
    if (!/^\d+$/.test(String(data.sort_order)))
      errors.sort_order = "Order must be a nonnegative integer.";
    for (const [key, value] of Object.entries(data))
      if (String(value).length > 255) errors[key] = "Maximum length is 255.";
    for (const flag of department
      ? ["is_visible"]
      : ["is_visible", "is_leadership", "is_digital_lead", "fill_portrait"])
      data[flag] = Number(
        ["1", "yes", "true", "on"].includes(String(req.body[flag])),
      );
    const files = (req.files as Express.Multer.File[]) || [];
    const file = files[0];
    if (department) {
      if (!/^[\p{L}\p{M}\p{N}_-]{1,100}$/u.test(String(data.slug)))
        errors.slug = "Invalid department slug.";
      if (
        (
          await rows("SELECT id FROM team_departments WHERE slug=? AND id<>?", [
            data.slug,
            id || 0,
          ])
        ).length
      )
        errors.slug = "The slug has already been taken.";
    } else {
      if (
        data.team_department_id &&
        !(
          await rows("SELECT id FROM team_departments WHERE id=?", [
            data.team_department_id,
          ])
        ).length
      )
        errors.team_department_id = "Invalid department.";
      if (
        !data.team_department_id &&
        !data.is_leadership &&
        !data.is_digital_lead
      )
        errors.team_department_id = "Choose a department for this member.";
      Object.assign(errors, await imageErrors(files, ["photo"]));
      if (file && (file.size > 2097152 || /\.gif$/i.test(file.originalname)))
        errors.photo = "Use JPEG, PNG or WebP up to 2048 kilobytes.";
    }
    if (Object.keys(errors).length) return invalid(req, res, url, errors);
    let created: string | undefined;
    let replaced: string | undefined;
    try {
      const found = await transaction(async (c) => {
        const previous = id
          ? (
              await rows(
                "SELECT * FROM ?? WHERE id=? FOR UPDATE",
                [table, id],
                c,
              )
            )[0]
          : null;
        if (id && !previous) return false;
        if (!department && (file || req.body.remove_photo === "1")) {
          replaced = previous?.photo;
          data.photo = null;
          if (file) {
            await mkdir(folder, { recursive: true });
            const name =
              randomBytes(20).toString("hex") +
              path.extname(file.originalname).toLowerCase();
            await writeFile(path.join(folder, name), file.buffer, {
              flag: "wx",
            });
            created = "team/" + name;
            data.photo = created;
          }
        }
        await save(c, table, data, id);
        return true;
      });
      if (!found) return res.sendStatus(404);
    } catch (error) {
      await cleanup(created);
      throw error;
    }
    await cleanup(replaced);
    return redirect(req, res, url, {
      message: department ? "Department saved." : "Team member saved.",
    });
  };
  team.post("/" + section, write);
  team
    .route("/" + section + "/:id")
    .put(write)
    .delete(async (req, res) => {
      const record = await transaction(async (c) => {
        const [row] = await rows(
          "SELECT * FROM ?? WHERE id=? FOR UPDATE",
          [table, req.params.id],
          c,
        );
        if (row) await c.query("DELETE FROM ?? WHERE id=?", [table, row.id]);
        return row;
      });
      if (!record) return res.sendStatus(404);
      await cleanup(record.photo);
      return redirect(req, res, url, {
        message: department
          ? "Department deleted. Its members are now unassigned."
          : "Team member deleted.",
      });
    });
}
