import { Data, frontend, image, pick, iso, bengali } from "./common";
import { rows } from "../editorial";
import { cleanHtml } from "../publishing";
import { encode } from "html-entities";

export function entity(kind: string, r: Data, detail = false) {
  const path: Record<string, string> = {
    category: "",
    subcategory: (r.parent_alias ?? "news") + "/",
    division: "country/",
    district: "country/" + r.parent_alias + "/",
    upazila: "country/" + r.division_alias + "/" + r.parent_alias + "/",
    tag: "topic/",
    writer: "author/",
  };
  const data: Data = {
    ...pick(r, "id name alias"),
    photo: image(kind === "tag" ? r.image : r.photo),
    full_url: frontend + "/" + path[kind] + (r.alias ?? ""),
  };
  if (kind === "writer") data.title = r.title ?? null;
  else if (kind === "tag" || kind === "subcategory")
    data.sorting = r.sorting ?? null;
  else data.name_bn = r.name_bn ?? null;
  if (detail) {
    Object.assign(
      data,
      pick(
        r,
        kind === "writer"
          ? "description"
          : "description meta_title meta_keywords meta_description",
      ),
    );
    if (["tag", "writer"].includes(kind))
      Object.assign(data, {
        status: r.status,
        created_at: iso(r.created_at),
        updated_at: iso(r.updated_at),
      });
  }
  return data;
}
function description(r: Data) {
  const source = String(r.content_brief || r.content_details || "");
  let text = source
    .replace(/\[\d+\]/g, "")
    .replace(/<!--[\s\S]*?-->|<\/?[a-z!][^>]*>/gi, "");
  if (!r.content_brief)
    text = text
      .replace(/&(nbsp|lsquo|rsquo|ldquo|rdquo);/g, "")
      .replace(/\s+/gu, " ");
  const words = text.match(/^\s*(?:\S+\s*){1,100}/u)?.[0];
  return words && words.length < text.length ? words.trimEnd() + "..." : text;
}
async function indexed(table: string, ids: number[]) {
  const keys = [...new Set(ids.filter(Boolean))];
  const list = keys.length
    ? await rows("SELECT * FROM ?? WHERE deleted_at IS NULL AND id IN (?)", [
        table,
        keys,
      ])
    : [];
  return new Map(list.map((r) => [r.id, r]));
}
function links(r: Data, category?: Data) {
  return {
    full_image_path: image(r.bg_image_path),
    full_url: frontend + "/" + (category?.alias ?? "news") + "/" + r.id,
  };
}
async function details(html: string) {
  if (!html) return html;
  const safe = cleanHtml(html);
  const ids = [...safe.matchAll(/\[(\d+)\]/g)].map((m) => m[1]);
  if (!ids.length) return safe;
  const related = await rows(
    "SELECT n.id,n.heading,n.bg_image_path,c.alias FROM bn_contents n LEFT JOIN bn_categories c ON c.id=n.category_id AND c.deleted_at IS NULL WHERE n.deleted_at IS NULL AND n.show_content=1 AND n.id IN (?)",
    [ids],
  );
  return safe.replace(/\[(\d+)\]/g, (_, id) => {
    const r = related.find((item) => item.id === Number(id));
    if (!r) return "";
    const heading = encode(r.heading),
      url = encode(links(r, r).full_url),
      src = encode(image(r.bg_image_path) ?? "");
    return `
                <div class='max-w-[360px] bg-gray-100 mx-auto my-2'>
                  <a class='block group overflow-hidden' href='${url}'>
                    <div class='flex gap-2 items-center'>
                      <div class='w-[120px] shrink-0'>
                        <div class='aspect-16/10'>
                          <img alt='${heading}' loading='lazy' width='160' height='100' src='${src}' class='h-full w-full object-cover' style='margin:0'/>
                        </div>
                      </div>
                      <div class='flex-1'>
                        <h4 class='group-hover:text-blue-700 font-semibold leading-6 mb-0'>${heading}</h4>
                      </div>
                    </div>
                  </a>
                </div>
            `;
  });
}
export const published =
  "bn_contents WHERE deleted_at IS NULL AND show_content=1";
export const byCategory =
  "(category_id=? OR FIND_IN_SET(?,secondary_category_ids))";
export async function latest(filter = "", args: unknown[] = [], limit = 10) {
  return rows(
    "SELECT * FROM " + published + filter + " ORDER BY created_at DESC LIMIT ?",
    [...args, limit],
  );
}
export function ordered(ids: string, limit?: number) {
  const keys = ids.split(",").map(Number).filter(Boolean);
  return keys.length
    ? rows(
        "SELECT * FROM " +
          published +
          " AND id IN (?) ORDER BY FIELD(id,?) LIMIT ?",
        [keys, keys, limit ?? keys.length],
      )
    : [];
}
export async function articles(
  list: Data[],
  inc: string[],
  mode: "list" | "search" | "detail" | "latest" | "writer" = "list",
) {
  const categories = await indexed(
    "bn_categories",
    list.map((r) => r.category_id),
  );
  const detailed =
    ["detail", "latest"].includes(mode) &&
    !inc.includes("contents") &&
    !inc.includes("position_contents");
  const writers =
    detailed || inc.includes("writer")
      ? await indexed(
          "writers",
          list.map((r) => r.writer_id),
        )
      : new Map();
  return Promise.all(
    list.map(async (r, index) => {
      // Laravel's resource collection passes the item index as the forceMinimal argument.
      const full = detailed && index === 0;
      const showWriter = full || inc.includes("writer");
      const category = categories.get(r.category_id),
        writer = writers.get(r.writer_id);
      const data: Data = {
        ...pick(r, "id sub_heading heading"),
        ...links(r, category),
        created_at: iso(r.created_at),
        created_at_bangla: bengali(r.created_at, full),
      };
      if (showWriter)
        data.writer = {
          ...(writer
            ? entity("writer", writer, mode === "writer")
            : {
                id: null,
                name: r.writers || "Staff Reporter",
                alias: null,
                photo: null,
                full_url: null,
              }),
          custom_writer: r.writers || null,
        };
      if (!full) {
        data.description = description(r);
        if (mode === "search") data.categoryName = category?.name ?? null;
        return data;
      }
      Object.assign(
        data,
        pick(
          r,
          "category_id sub_category_id meta_keywords meta_title meta_description content_brief initial bg_image_caption all_tags tag_ids sound_path video_path is_timeline share_count related_content content_url",
        ),
        {
          updated_at: iso(r.updated_at),
          updated_at_bangla: bengali(r.updated_at, true),
          content_details: await details(r.content_details),
        },
      );
      if (mode === "detail")
        data.tags = (
          await rows(
            "SELECT t.* FROM tags t JOIN bn_content_tag p ON p.tag_id=t.id WHERE p.bn_content_id=?",
            [r.id],
          )
        ).map((t) => entity("tag", t));
      if (inc.includes("category"))
        data.category = category ? entity("category", category) : null;
      if (inc.includes("next_ids")) {
        const tag = r.all_tags?.split(",")[0].trim();
        const next = await latest(
          " AND id<>? AND " + (tag ? "all_tags LIKE ?" : "category_id <=> ?"),
          [r.id, tag ? "%" + tag + "%" : r.category_id],
          4,
        );
        data.next_ids = await articles(next, inc);
      }
      return data;
    }),
  );
}
