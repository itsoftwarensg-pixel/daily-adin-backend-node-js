import { Router, Response } from "express";
import { DateTime } from "luxon";
import { readFile } from "node:fs/promises";
import ejs from "ejs";
import { zone, required } from "./database";
import { protectedEmails } from "./management";
import { bangla, now, pagination, render, rows } from "./editorial";

export const reports = Router();
reports.get("/bn-content/total-hits", async (req, res) => {
  const categories = await rows(
    "SELECT * FROM bn_categories WHERE deleted_at IS NULL",
  );
  const args: unknown[] = [];
  let where = " WHERE c.deleted_at IS NULL";
  if (req.query.days) {
    const days = Number(req.query.days);
    if (!Number.isFinite(days)) return res.sendStatus(422);
    where += " AND c.created_at>=?";
    args.push(
      DateTime.now()
        .setZone(zone)
        .minus({ days })
        .toFormat("yyyy-MM-dd HH:mm:ss"),
    );
  }
  if (req.query.category_id) {
    where += " AND c.category_id=?";
    args.push(req.query.category_id);
  }
  const from =
    " FROM bn_contents c LEFT JOIN bn_total_hits h ON h.bn_content_id=c.id" +
    where;
  const [count] = await rows("SELECT COUNT(*) total" + from, args);
  const pager = pagination(req, count.total, 30);
  const bnContents = await rows(
    "SELECT c.id,c.heading,c.created_at,c.category_id,c.sub_category_id,COALESCE(h.total_hits,0) report_hits" +
      from +
      " ORDER BY report_hits DESC,c.id DESC LIMIT 30 OFFSET ?",
    [...args, pager.offset],
  );
  const subs = await rows(
    "SELECT id,name FROM bn_sub_categories WHERE deleted_at IS NULL",
  );
  for (const item of bnContents) {
    item.category = categories.find((c) => c.id === item.category_id);
    item.subCategory = subs.find((c) => c.id === item.sub_category_id);
  }
  render(req, res, "total-hit/index", { categories, bnContents, pager });
});

async function pdf(
  res: Response,
  template: string,
  data: Record<string, unknown>,
  filename: string,
) {
  const html = await ejs.renderFile("views/report/" + template + ".ejs", data);
  const font = await readFile("public/fonts/SolaimanLipi.ttf");
  const { default: puppeteer } = await import("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath: required("CHROME_PATH"),
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setOfflineMode(true);
    await page.setContent(html);
    await page.addStyleTag({
      content:
        "@font-face{font-family:solaimanlipi;src:url(data:font/ttf;base64," +
        font.toString("base64") +
        ")}",
    });
    const bytes = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "10mm", bottom: "10mm", left: "10mm", right: "10mm" },
    });
    res.attachment(filename).send(Buffer.from(bytes));
  } finally {
    await browser.close();
  }
}

reports.get(
  [
    "/report",
    "/report/export-pdf",
    "/report/export-excel",
    "/report/:id",
    "/report/:id/contents",
    "/report/:id/export-pdf",
  ],
  async (req, res) => {
    const today = DateTime.now().setZone(zone);
    const summaryPdf = req.path === "/report/export-pdf";
    const excel = req.path === "/report/export-excel";
    const startDate = String(
      req.query.start_date ||
        (summaryPdf ? today.minus({ days: 7 }) : today).toISODate(),
    );
    const endDate = String(
      req.query.end_date || (summaryPdf ? today.toISODate() : startDate),
    );
    if (
      ![startDate, endDate].every(
        (date) =>
          /^\d{4}-\d\d-\d\d$/.test(date) && DateTime.fromISO(date).isValid,
      )
    )
      return res.sendStatus(422);
    const userId = Number(req.query.user_id) || null;
    const reportQuery =
      "?start_date=" +
      startDate +
      "&end_date=" +
      endDate +
      (userId ? "&user_id=" + userId : "");
    const range = [startDate + " 00:00:00", endDate + " 23:59:59"];
    const common = {
      startDate,
      endDate,
      userId,
      reportQuery,
      now,
      bangla,
      bnDate: (date: string) =>
        bangla(date + " 00:00:00")
          .split(",")[0]
          .replace(/ ([০-৯]{4})$/, ", $1"),
      bnNum: (n: number) =>
        String(n).replace(/\d/g, (v) => "০১২৩৪৫৬৭৮৯"[Number(v)]),
      sum: (list: Record<string, number>[], field: string) =>
        list.reduce((sum, row) => sum + Number(row[field]), 0),
    };
    const query =
      "SELECT u.*, " +
      "(SELECT COUNT(*) FROM bn_contents c WHERE c.created_by=u.id AND c.deleted_at IS NULL AND c.created_at BETWEEN ? AND ?) contents_count, " +
      "(SELECT COUNT(*) FROM bn_content_histories h WHERE h.user_id=u.id AND h.action='update' AND h.created_at BETWEEN ? AND ?) updates_count " +
      "FROM users u WHERE u.deleted_at IS NULL";
    const slug = (name: string) => name.toLowerCase().replace(/[\\/\s]+/g, "-");
    if (req.params.id) {
      const [subject] = await rows(
        "SELECT id,name,email,role_id,contents_count,updates_count FROM (" +
          query +
          " AND u.id=?) report_user",
        [...range, ...range, req.params.id],
      );
      if (!subject) return res.sendStatus(404);
      const [role] = await rows(
        "SELECT name FROM roles WHERE id=? AND deleted_at IS NULL",
        [subject.role_id],
      );
      subject.role = role;
      if (req.path.endsWith("/contents") || req.path.endsWith("/export-pdf")) {
        const partial = req.path.endsWith("/contents");
        const dated = !partial || (req.query.start_date && req.query.end_date);
        const contents = await rows(
          "SELECT c.id,c.heading,c.created_at,c.show_content,b.name categoryName,b.alias FROM bn_contents c LEFT JOIN bn_categories b ON b.id=c.category_id AND b.deleted_at IS NULL WHERE c.deleted_at IS NULL AND c.created_by=?" +
            (dated ? " AND c.created_at BETWEEN ? AND ?" : "") +
            " ORDER BY c.created_at DESC" +
            (partial ? " LIMIT 15 OFFSET ?" : ""),
          [
            subject.id,
            ...(dated ? range : []),
            ...(partial ? [pagination(req, 0, 15).offset] : []),
          ],
        );
        for (const item of contents) {
          item.category = { name: item.categoryName };
          item.frontend_url =
            required("FRONTEND_URL").replace(/\/$/, "") +
            "/" +
            (item.alias ?? "news") +
            "/" +
            item.id;
        }
        if (partial)
          return res.render("report/content-list", { contents, bangla });
        return pdf(
          res,
          "user-pdf",
          { ...common, subject, contents },
          "report-" +
            slug(subject.name) +
            "-" +
            startDate +
            "-to-" +
            endDate +
            ".pdf",
        );
      }
      const [creates] = await rows(
        "SELECT COUNT(*) total FROM bn_content_histories WHERE user_id=? AND action='create' AND created_at BETWEEN ? AND ?",
        [subject.id, ...range],
      );
      return render(req, res, "report/show", {
        ...common,
        title: "User Report - " + subject.name,
        subject,
        contentsCount: subject.contents_count,
        updatesCount: subject.updates_count,
        createsCount: creates.total,
      });
    }
    const allUsers = await rows(
      "SELECT id,name,email FROM users WHERE deleted_at IS NULL AND email NOT IN (?) ORDER BY name",
      [protectedEmails],
    );
    // Match Eloquent's row projection during sorting, including ties. Only
    // return report fields to Node, never the account credentials.
    const users = await rows(
      "SELECT id,name,email,role_id,contents_count,updates_count FROM (" +
        query +
        " AND u.email NOT IN (?)" +
        (userId ? " AND u.id=?" : "") +
        " ORDER BY contents_count DESC LIMIT 18446744073709551615) report_users",
      [...range, ...range, protectedEmails, ...(userId ? [userId] : [])],
    );
    const roles = await rows(
      "SELECT id,name FROM roles WHERE deleted_at IS NULL",
    );
    for (const user of users)
      user.role = roles.find((r) => r.id === user.role_id);
    const filename = "user-report-" + startDate + "-to-" + endDate;
    if (excel) {
      const { default: writeExcelFile } = await import("write-excel-file/node");
      const sheet = [
        ["Name", "Email", "Role", "Created Content", "Updated Content"],
        ...users.map((u) => [
          u.name,
          u.email,
          u.role?.name ?? "N/A",
          u.contents_count,
          u.updates_count,
        ]),
      ];
      const workbook = writeExcelFile(
        sheet.map((row) => row.map((value) => ({ value }))),
        { sheet: "User Report" },
      );
      return res.attachment(filename + ".xlsx").send(await workbook.toBuffer());
    }
    if (summaryPdf)
      return pdf(
        res,
        "pdf",
        { ...common, users, allUsers },
        filename +
          (userId ? "-" + slug(users[0]?.name ?? "user") : "") +
          ".pdf",
      );
    const pager = pagination(req, users.length, 20);
    render(req, res, "report/index", {
      ...common,
      title: "User Reports",
      users: users.slice(pager.offset, pager.offset + 20),
      allUsers,
      pager,
    });
  },
);
