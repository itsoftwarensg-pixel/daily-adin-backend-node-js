import { PoolConnection, RowDataPacket } from "mysql2/promise";
import { randomUUID } from "node:crypto";
import sanitize from "sanitize-html";
import { Fields, rows, save, now } from "./editorial";
import { db } from "./database";

const color = [
  /^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i,
  /^[a-z]{1,20}$/i,
  /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0(?:\.\d+)?|1(?:\.0+)?))?\s*\)$/i,
];
export function cleanHtml(html: string) {
  return sanitize(html, {
    allowedTags:
      "a b blockquote br div em figcaption figure h2 h3 h4 hr i img li ol p span strong table tbody td th thead tr u ul".split(
        " ",
      ),
    allowedAttributes: {
      "*": "alt class colspan height href loading rel rowspan src target title width style".split(
        " ",
      ),
    },
    allowedStyles: { "*": { color, "background-color": color } },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    transformTags: {
      "*": (tagName, attribs) => {
        if (tagName === "a" && attribs.target === "_blank")
          attribs.rel = "noopener noreferrer";
        if (attribs.src && !/^(?:https?:|\/|#)/i.test(attribs.src))
          delete attribs.src;
        if (
          attribs.href &&
          !/^(?:https?:|mailto:|tel:|\/|#)/i.test(attribs.href)
        )
          delete attribs.href;
        return { tagName, attribs };
      },
    },
  }).replace(/<(br|hr|img)([^>]*) \/>/g, "<$1$2>");
}

export async function history(
  connection: PoolConnection,
  id: number,
  user: number,
  data: Fields,
  previous?: RowDataPacket,
) {
  const changes: Record<string, unknown> = {};
  if (previous) {
    for (const [key, value] of Object.entries(data)) {
      if (["updated_at", "created_at", "created_by"].includes(key)) continue;
      if (String(previous[key] ?? "") !== String(value ?? ""))
        changes[key] = { old: previous[key], new: value };
    }
    if (!Object.keys(changes).length) return;
  }
  await save(connection, "bn_content_histories", {
    bn_content_id: id,
    user_id: user,
    action: previous ? "update" : "create",
    changes: previous ? JSON.stringify(changes) : null,
  });
}

export const unlocked = {
  editable: 1,
  editing_by: null,
  editing_by_id: null,
  editing_started_at: null,
};
const slots = {
  category_inner: "category_inner_position",
  category_home: "category_home_position",
  lead: "special_category_position",
};

export async function positions(category: number, id: number) {
  const positions = await rows(
    "SELECT * FROM bn_manage_positions WHERE position_type='lead' OR position_type_id=?",
    [category],
  );
  function index(type: string) {
    const row = positions.find((item) => item.position_type === type);
    const slot = String(row?.ids ?? "")
      .split(",")
      .indexOf(String(id));
    return slot < 0 ? null : slot + 2;
  }
  return {
    categoryHomeIndexPosition: index("category_home"),
    categoryInnerIndexPosition: index("category_inner"),
    leadIndexPosition: index("lead"),
  };
}

export async function syncPositions(
  connection: PoolConnection,
  id: number,
  data: Fields,
  previous?: RowDataPacket,
) {
  const positions = await rows(
    "SELECT * FROM bn_manage_positions WHERE position_type='lead' OR (position_type IN ('category_home','category_inner') AND position_type_id IN (?,?)) ORDER BY id FOR UPDATE",
    [data.category_id, previous?.category_id ?? null],
    connection,
  );
  for (const [type, field] of Object.entries(slots)) {
    const lead = type === "lead";
    const position = positions.find(
      (p) =>
        p.position_type === type &&
        (lead || p.position_type_id == data.category_id),
    );
    if (position) {
      const original: string[] = position.ids ? position.ids.split(",") : [];
      const current = original.indexOf(String(id));
      const ids = original.filter((entry) => entry !== String(id));
      const slot = Number(data[field]) - 2;
      if (Number(data.show_content) === 1) {
        if (lead && current >= 0 && (slot < 0 || slot === current))
          ids.splice(current, 0, String(id));
        else if (slot >= 0) ids.splice(slot, lead ? 1 : 0, String(id));
      }
      const updated = ids.slice(0, position.max_content ?? 9).join(",");
      if (updated !== position.ids)
        await save(
          connection,
          "bn_manage_positions",
          { ids: updated },
          position.id,
        );
    }
    if (!lead && previous && previous.category_id != data.category_id) {
      const old = positions.find(
        (p) =>
          p.position_type === type &&
          p.position_type_id === previous.category_id,
      );
      if (old?.ids)
        await save(
          connection,
          "bn_manage_positions",
          {
            ids: old.ids
              .split(",")
              .filter((v: string) => v !== String(id))
              .join(","),
          },
          old.id,
        );
    }
  }
}

export async function syncTags(
  connection: PoolConnection,
  id: number,
  tags: string,
) {
  const before = await rows(
    "SELECT tag_id FROM bn_content_tag WHERE bn_content_id=? FOR UPDATE",
    [id],
    connection,
  );
  const previous = new Set(before.map((row) => Number(row.tag_id)));
  const next = new Set(tags.split(",").map(Number).filter(Boolean));
  for (const tag of [...new Set([...previous, ...next])].sort(
    (a, b) => a - b,
  )) {
    if (previous.has(tag) === next.has(tag)) continue;
    if (next.has(tag))
      await save(connection, "bn_content_tag", {
        bn_content_id: id,
        tag_id: tag,
      });
    else
      await connection.execute(
        "DELETE FROM bn_content_tag WHERE bn_content_id=? AND tag_id=?",
        [id, tag],
      );
    await connection.execute(
      "UPDATE tags SET contents_count=contents_count+?,updated_at=? WHERE id=?",
      [next.has(tag) ? 1 : -1, now(), tag],
    );
  }
}

export async function refresh(id: number | null) {
  const revision = randomUUID();
  const key = (process.env.CACHE_PREFIX ?? "") + "api:home:revision";
  try {
    await db.execute(
      "INSERT INTO cache (\`key\`,value,expiration) VALUES (?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value),expiration=VALUES(expiration)",
      [
        key,
        's:36:"' + revision + '";',
        Math.floor(Date.now() / 1000) + 315360000,
      ],
    );
    const { NEWS_REVALIDATION_URL: url, NEWS_REVALIDATION_SECRET: secret } =
      process.env;
    if (url && secret) {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ articleId: id }),
        redirect: "error",
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok)
        console.warn(
          "News revalidation returned HTTP",
          response.status,
          "for article",
          id,
        );
    }
  } catch {
    console.warn("News cache refresh failed for article", id);
  }
}
