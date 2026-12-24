import { Router } from "express";
import { rows } from "../editorial";
import { cached, frontend, date, missing, Data } from "./common";
import { published, byCategory } from "./resources";

export const sitemaps = Router();
const stamp = (value?: string) =>
  date(value).toISO({ suppressMilliseconds: true });
const loc = (path: string) => frontend + "/" + path;
const active = " WHERE status=1 AND deleted_at IS NULL";
async function index() {
  const entries = [];
  for (const [name, table, sort, field] of [
    ["news", "bn_contents", "updated_at", "created_at"],
    ["category", "bn_categories", "updated_at", "updated_at"],
    ["sub-category", "bn_sub_categories", "updated_at", "updated_at"],
    ["topic", "tags", "updated_at", "updated_at"],
    ["video", "videos", "created_at", "created_at"],
    ["photo", "photo_albums", "created_at", "created_at"],
  ]) {
    const source =
      name === "news"
        ? published
        : table + (name === "topic" ? " WHERE status=1" : active);
    const [latest] = await rows(
      "SELECT ?? AS value FROM " + source + " ORDER BY ?? DESC LIMIT 1",
      [field, sort],
    );
    entries.push({
      loc: loc("sitemaps/" + name + "-sitemap.xml"),
      lastmod: stamp(latest?.value),
    });
  }
  for (const cat of await rows("SELECT id,alias FROM bn_categories" + active)) {
    const [latest] = await rows(
      "SELECT created_at FROM " +
        published +
        " AND " +
        byCategory +
        " ORDER BY created_at DESC LIMIT 1",
      [cat.id, cat.id],
    );
    if (latest)
      entries.push({
        loc: loc(cat.alias + "/sitemap.xml"),
        lastmod: stamp(latest.created_at),
      });
  }
  return entries;
}
async function entries(type: string, category?: Data) {
  switch (type) {
    case "index":
      return index();
    case "news":
      return (
        await rows(
          "SELECT n.id,n.created_at,n.heading,c.alias FROM bn_contents n LEFT JOIN bn_categories c ON n.category_id=c.id AND c.deleted_at IS NULL WHERE n.show_content=1 AND n.deleted_at IS NULL ORDER BY n.id DESC LIMIT 100",
        )
      ).map((r) => ({
        loc: loc((r.alias ?? "news") + "/" + r.id),
        publication_date: stamp(r.created_at),
        title: r.heading,
      }));
    case "categories":
      return (
        await rows(
          "SELECT alias FROM bn_categories" + active + " ORDER BY sorting",
        )
      ).map((r) => ({ loc: loc(r.alias) }));
    case "sub-categories": {
      const subs = await rows(
        "SELECT alias,category_id FROM bn_sub_categories" +
          active +
          " ORDER BY sorting",
      );
      const cats = await rows(
        "SELECT id,alias FROM bn_categories WHERE deleted_at IS NULL",
      );
      return subs.flatMap((r) => {
        const cat = cats.find((c) => c.id === r.category_id);
        return cat ? [{ loc: loc(cat.alias + "/" + r.alias) }] : [];
      });
    }
    case "topics":
      return (
        await rows(
          "SELECT alias,updated_at FROM tags WHERE status=1 ORDER BY sorting",
        )
      ).map((r) => ({
        loc: loc("topic/" + (r.alias ?? "")),
        lastmod: stamp(r.updated_at),
      }));
    case "videos":
    case "photos":
      return (
        await rows(
          "SELECT id,updated_at FROM ??" + active + " ORDER BY id DESC",
          [type === "videos" ? "videos" : "photo_albums"],
        )
      ).map((r) => ({
        loc: loc(type + "/" + r.id),
        lastmod: stamp(r.updated_at),
      }));
    case "category":
      return (
        await rows(
          "SELECT id,updated_at FROM " +
            published +
            " AND " +
            byCategory +
            " ORDER BY id DESC LIMIT 100",
          [category!.id, category!.id],
        )
      ).map((r) => ({
        loc: loc(category!.alias + "/" + r.id),
        lastmod: stamp(r.updated_at),
      }));
  }
}
sitemaps.get(
  ["/sitemaps", "/sitemaps/:type", "/sitemaps/category/:slug"],
  async (req, res) => {
    const { slug } = req.params as Record<string, string>;
    const type = slug ? "category" : String(req.params.type || "") || "index";
    if (
      (slug && !/^[a-z-]+$/.test(slug)) ||
      (req.params.type &&
        ![
          "news",
          "categories",
          "sub-categories",
          "topics",
          "videos",
          "photos",
        ].includes(type))
    )
      return missing(res);
    const [category] = slug
      ? await rows(
          "SELECT id,alias FROM bn_categories" +
            active +
            " AND alias=? LIMIT 1",
          [slug],
        )
      : [];
    if (slug && !category)
      return res
        .status(404)
        .json({
          success: false,
          status: 404,
          data: null,
          message: "Category not found",
        });
    const title =
      type === "index"
        ? "Sitemap index"
        : type === "category"
          ? "Category articles sitemap"
          : type.charAt(0).toUpperCase() + type.slice(1) + " sitemap";
    return cached(res, "sitemap:" + req.path, async () => ({
      success: true,
      status: 200,
      data: await entries(type, category),
      message: title + " retrieved successfully",
    }));
  },
);
