import "server-only";
import { revalidatePath } from "next/cache";

/**
 * The public mat pages (/, /embed, /film/*, /book/*) are cached and rebuilt
 * at most hourly (see `revalidate` on each page). Every admin write calls
 * this, so a sync, a drag or a shelve shows up on the next visit instead of
 * waiting for the hour.
 */
export function refreshMat(): void {
  revalidatePath("/", "layout");
}
