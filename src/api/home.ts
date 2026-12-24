import { Router } from "express";
import { rows } from "../editorial";
import {
  Data,
  includes,
  query,
  ok,
  frontend,
  origin,
  image,
  pick,
  iso,
  cached,
  date,
} from "./common";
import { articles, latest, ordered } from "./resources";
import { filter } from "./catalog";
import { embed, photo, video } from "./media";

export const home = Router();
async function headlines(popular: boolean, inc: string[], detail = false) {
  const list = popular
    ? await rows(
        "SELECT n.* FROM bn_contents n LEFT JOIN bn_total_hits h ON h.bn_content_id=n.id WHERE n.created_at>=? AND n.show_content=1 AND n.deleted_at IS NULL ORDER BY h.total_hits DESC LIMIT 10",
        [date().minus({ days: 30 }).toFormat("yyyy-MM-dd HH:mm:ss")],
      )
    : await latest();
  return {
    name: popular ? "Popular News" : "Recent News",
    url: null,
    contents: await articles(list, inc, detail ? "latest" : "list"),
  };
}
home.get("/contents/latest-popular", async (req, res) => {
  const inc = query(req, "include") ? includes(req) : ["latest", "popular"];
  const data: Data = {};
  if (inc.includes("latest")) data.recent = await headlines(false, inc, true);
  if (inc.includes("popular")) data.popular = await headlines(true, inc, true);
  return ok(res, Object.keys(data).length ? data : []);
});
home.get("/home", async (req, res) => {
  const [revision] = await rows("SELECT value FROM cache WHERE ??=?", [
    "key",
    (process.env.CACHE_PREFIX ?? "") + "api:home:revision",
  ]);
  const host = origin(req);
  const inc = includes(req);
  return cached(
    res,
    JSON.stringify([host, revision?.value, inc]),
    async () => {
      const data: Data = Object.create(null);
      const positions = await rows("SELECT * FROM bn_manage_positions");
      const categories = await rows(
        "SELECT * FROM bn_categories WHERE deleted_at IS NULL",
      );
      async function placed(type: string, category?: number, opinion = false) {
        const pos = positions.find(
          (p) =>
            p.position_type === type &&
            (!category || p.position_type_id === category),
        );
        return pos?.ids
          ? articles(
              await ordered(pos.ids, pos.max_content ?? 10),
              opinion ? [...inc, "writer"] : inc,
            )
          : [];
      }
      async function topic(tag: Data, limit: number) {
        const [condition, values] = filter("tag", tag.id);
        return {
          name: tag.name,
          url: host + "/tags/" + tag.alias,
          contents: await articles(
            await latest(" AND " + condition, values, limit),
            inc,
          ),
        };
      }
      for (const raw of new Set(inc)) {
        const item = raw.trim();
        if (!item || item === "0") continue;
        switch (item) {
          case "lead":
          case "special":
          case "scroll_pos": {
            data[item] = {
              name:
                item === "lead"
                  ? "Lead News"
                  : item === "special"
                    ? "Special News"
                    : "Scroll News (Position)",
              url: null,
              contents: await placed(item === "scroll_pos" ? "scroll" : item),
            };
            break;
          }
          case "scroll":
            data.scroll = {
              name: "Scroll News",
              url: null,
              contents: await articles(
                await latest(" AND show_in_scroll=1"),
                inc,
              ),
            };
            break;
          case "recent":
          case "popular":
            data[item] = await headlines(item === "popular", inc);
            break;
          case "special_event": {
            const [event] = await rows(
              "SELECT * FROM bn_manage_special_event WHERE active_status=1 ORDER BY id DESC LIMIT 1",
            );
            data.special_event = event?.news_ids
              ? {
                  name: event.event_name,
                  url: event.event_url,
                  contents: await articles(await ordered(event.news_ids), inc),
                }
              : null;
            break;
          }
          case "trending_tag": {
            const ids = positions.find((r) => r.position_type === item)?.ids;
            const tags = ids
              ? await rows("SELECT * FROM tags WHERE status=1 AND id IN (?)", [
                  ids.split(","),
                ])
              : [];
            data[item] = await Promise.all(tags.map((t) => topic(t, 10)));
            break;
          }
          case "photo":
            data.photo = {
              name: "Photo Gallery",
              url: host + "/photos",
              contents: (
                await rows(
                  "SELECT * FROM photo_albums WHERE status=1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 6",
                )
              ).map(photo),
            };
            break;
          case "video":
            data.video = {
              name: "Video Gallery",
              url: host + "/videos",
              contents: (
                await rows(
                  "SELECT * FROM videos WHERE status=1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 8",
                )
              ).map(video),
            };
            break;
          case "home_video":
            data[item] = {
              name: "Home Video Section",
              contents: (
                await rows(
                  "SELECT * FROM home_video_sections WHERE status=1 ORDER BY created_at DESC",
                )
              ).map((r) => ({
                ...pick(r, "id heading embed_code"),
                video_id: embed(r.embed_code, r.type == 1),
                type: r.type == 1 ? "youtube" : "facebook",
                is_live: r.is_live == 1,
                status: r.status == 1,
                created_at: iso(r.created_at),
                updated_at: iso(r.updated_at),
              })),
            };
            break;
          case "star_program": {
            const [r] = await rows(
              "SELECT * FROM star_programs WHERE status=1 LIMIT 1",
            );
            data[item] = {
              name: "Star Program",
              contents: r
                ? {
                    ...pick(r, "identity details quote video_link"),
                    photo_path: image(r.photo),
                    video_id:
                      embed(r.video_link) ??
                      r.video_link?.match(/(?:videos|reel)\/(\d+)/)?.[1] ??
                      null,
                    status: true,
                  }
                : null,
            };
            break;
          }
          default: {
            const cat =
              categories.find((c) => String(c.id) === item) ??
              categories.find((c) => c.alias === item);
            if (cat) {
              data[cat.alias] = {
                name: item === "opinion" ? "Opinion" : cat.name,
                url: frontend + "/" + cat.alias,
                contents: await placed(
                  "category_home",
                  cat.id,
                  item === "opinion",
                ),
              };
              break;
            }
            const [sub] = await rows(
              "SELECT * FROM bn_sub_categories WHERE deleted_at IS NULL AND (alias=? OR id=?) LIMIT 1",
              [item, item],
            );
            if (sub) {
              const owner = categories.find((c) => c.id === sub.category_id);
              data[sub.alias] = {
                name: sub.name,
                url: frontend + "/" + owner?.alias + "/" + sub.alias,
                contents: await articles(
                  await latest(" AND sub_category_id=?", [sub.id], 5),
                  inc,
                ),
              };
              break;
            }
            const [tag] = await rows(
              "SELECT * FROM tags WHERE alias=? OR id=? LIMIT 1",
              [item, item],
            );
            if (tag) data[tag.alias] = await topic(tag, 5);
          }
        }
      }
      return { success: true, data: Object.keys(data).length ? data : [] };
    },
    true,
  );
});
