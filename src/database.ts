import "dotenv/config";
import mysql, { RowDataPacket } from "mysql2/promise";
import { DateTime } from "luxon";

export function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error("Missing " + key);
  return value;
}

export const zone = required("APP_TIMEZONE");
export const db = mysql.createPool({
  host: required("DB_HOST"),
  port: Number(required("DB_PORT")),
  user: required("DB_USERNAME"),
  password: process.env.DB_PASSWORD,
  database: required("DB_DATABASE"),
  charset: "utf8mb4",
  dateStrings: true,
  jsonStrings: true,
});

let cache: { day: string; expires: number; counts: RowDataPacket } | undefined;

export async function dashboardCounts() {
  const today = DateTime.now().setZone(zone).startOf("day");
  const day = today.toISODate()!;
  if (cache?.day === day && cache.expires > Date.now()) return cache.counts;

  const [rows] = await db.execute<RowDataPacket[]>(
    `
    SELECT
      (SELECT COUNT(*) FROM bn_contents WHERE deleted_at IS NULL AND show_content=1) AS totalContentCount,
      (SELECT COUNT(*) FROM bn_contents WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?) AS totalUploadTodayCount,
      (SELECT COUNT(*) FROM bn_categories WHERE deleted_at IS NULL AND status=1) AS totalCategoryCount,
      (SELECT COUNT(*) FROM bn_sub_categories WHERE deleted_at IS NULL AND status=1) AS totalSubCategoryCount,
      (SELECT COUNT(*) FROM bn_special_categories WHERE deleted_at IS NULL AND status=1) AS totalSpecialCategoryCount,
      (SELECT COUNT(*) FROM tags WHERE status=1) AS totalTagCount,
      (SELECT COUNT(*) FROM photo_albums WHERE deleted_at IS NULL AND status=1) AS totalPhotoAlbumCount,
      (SELECT COUNT(*) FROM videos WHERE deleted_at IS NULL AND status=1) AS totalVideoCount
  `,
    [day, today.plus({ days: 1 }).toISODate()],
  );
  cache = { day, expires: Date.now() + 30000, counts: rows[0] };
  return cache.counts;
}
