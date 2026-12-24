import { Router } from "express";
import { rows } from "../editorial";
import {
  Data,
  image,
  pick,
  iso,
  bengali,
  query,
  paginate,
  origin,
  ok,
  missing,
} from "./common";

export const media = Router();
const labels: Record<number, string> = { 1: "নিউজ", 2: "বিশ্ব", 3: "বিনোদন" };
export function video(r: Data) {
  return {
    ...pick(r, "id title embed_code description video_category_id"),
    thumbnail: image(r.photo),
    video_category_name: labels[r.video_category_id] ?? null,
    created_at: iso(r.created_at),
    created_at_bangla: bengali(r.created_at),
  };
}
export function photo(r: Data): Data {
  return {
    ...pick(
      r,
      "id name name_bn description description_bn photographer_name photographer_name_bn",
    ),
    feature_image: image(r.image),
    created_at: iso(r.created_at),
    created_at_bangla: bengali(r.created_at),
  };
}
export function embed(code: string, youtube = true) {
  if (!code) return null;
  if (youtube)
    return (
      code.match(/embed\/([\w-]+)/)?.[1] ??
      code.match(/[?&]v=([\w-]+)/)?.[1] ??
      code.match(/youtu\.be\/([\w-]+)/)?.[1] ??
      null
    );
  try {
    code = decodeURIComponent(code);
  } catch {}
  return (
    code.match(/(?:videos|reel)\/(\d+)/)?.[1] ??
    code.match(/[?&]v=(\d+)/)?.[1] ??
    null
  );
}
function photoLinks(path: string, current: number, last: number) {
  const link = (page: number) => path + "?page=" + page;
  const prev = current > 1 ? link(current - 1) : null,
    next = current < last ? link(current + 1) : null;
  const range = (a: number, b: number) =>
    Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const pages =
    last < 14
      ? range(1, last)
      : current <= 7
        ? [...range(1, 10), 0, last - 1, last]
        : current > last - 7
          ? [1, 2, 0, ...range(last - 9, last)]
          : [1, 2, 0, ...range(current - 3, current + 3), 0, last - 1, last];
  return {
    links: { first: link(1), last: link(last), prev, next },
    buttons: [
      {
        url: prev,
        label: "&laquo; Previous",
        page: prev ? current - 1 : null,
        active: false,
      },
      ...pages.map((page) => ({
        url: page ? link(page) : null,
        label: page ? String(page) : "...",
        page: page || undefined,
        active: page === current,
      })),
      {
        url: next,
        label: "Next &raquo;",
        page: next ? current + 1 : null,
        active: false,
      },
    ],
  };
}
media.get(
  [
    "/photos",
    "/photos/category/:category",
    "/photos/:id",
    "/videos",
    "/videos/:id",
  ],
  async (req, res) => {
    const videos = req.path.startsWith("/videos");
    const { id, category } = req.params as Record<string, string>;
    if ((id || category) && !/^\d+$/.test(id || category)) return missing(res);
    const cat = videos
      ? parseInt(query(req, "category_id"), 10)
      : Number(category);
    if (videos && !id && cat && !labels[cat])
      return res
        .status(422)
        .json({ success: false, message: "Invalid video category." });
    const table = videos ? "videos" : "photo_albums";
    const where = table + " WHERE status=1 AND deleted_at IS NULL";
    const filtered = videos ? !!cat : !!category;
    const page = id
      ? null
      : await paginate(
          req,
          where +
            (filtered
              ? videos
                ? " AND video_category_id=?"
                : " AND photo_category_id=?"
              : ""),
          filtered ? [cat] : [],
          "ORDER BY created_at DESC",
          1,
          videos ? 50 : 20,
        );
    const records =
      page?.data ??
      (await rows("SELECT * FROM " + where + " AND id=? LIMIT 1", [id]));
    if (id && !records.length) return missing(res);
    const data: Data[] = records.map(videos ? video : photo);
    if (!videos && data.length) {
      const cats = await rows(
        "SELECT id,name FROM photo_categories WHERE deleted_at IS NULL AND id IN (?)",
        [records.map((r) => r.photo_category_id)],
      );
      data.forEach(
        (item, i) =>
          (item.category =
            cats.find((c) => c.id === records[i].photo_category_id) ?? null),
      );
      if (id)
        data[0].contents = (
          await rows("SELECT * FROM photos WHERE photo_album_id=?", [id])
        ).map((r) => ({
          ...pick(r, "id caption photographer"),
          image: image(r.image),
          created_at: iso(r.created_at),
        }));
    }
    if (!page) return res.json({ data: data[0] });
    if (category) {
      const path = origin(req) + req.baseUrl + req.path.replace(/\/$/, "");
      const { links, buttons } = photoLinks(
        path,
        page.current_page,
        page.last_page,
      );
      const { data: _, ...meta } = page;
      return res.json({ data, links, meta: { ...meta, links: buttons, path } });
    }
    return ok(res, { ...page, data });
  },
);
