import { lt, sql } from "drizzle-orm";
import { db } from "./db.ts";
import { WINDOW_MS, hashToken, limited } from "./guard.ts";
import { rateLimits } from "./schema.ts";

/** Zählt einen Versuch in der DB und meldet, ob `max` im Fenster überschritten ist. */
export async function tooMany(key: string, max: number, windowMs = WINDOW_MS): Promise<boolean> {
  const reset = new Date(Date.now() + windowMs);
  try {
    const [row] = await db
      .insert(rateLimits)
      .values({ key: hashToken(key), n: 1, resetAt: reset })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          n: sql`CASE WHEN ${rateLimits.resetAt} < now() THEN 1 ELSE ${rateLimits.n} + 1 END`,
          resetAt: sql`CASE WHEN ${rateLimits.resetAt} < now() THEN excluded.reset_at ELSE ${rateLimits.resetAt} END`,
        },
      })
      .returning({ n: rateLimits.n });
    return (row?.n ?? 1) > max;
  } catch (e) {
    // DB hakt: nicht alle aussperren, sondern auf den Zähler im Speicher zurückfallen.
    console.error("rate limit:", e instanceof Error ? e.message : e);
    return limited(key, max, windowMs);
  }
}

export async function pruneLimits(now = new Date()) {
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
}
