import { supabaseBrowser } from "./client";
import type { MediaEntry } from "@/lib/types";
import { groupRewatches } from "@/lib/rewatches";

/** The mat's entries plus when they were read, for the NEW badges (see
 *  Canvas's renderedAt). The time is taken here rather than in the page, so
 *  it is the moment the cached page was built. */
export async function getMat(): Promise<{ entries: MediaEntry[]; renderedAt: number }> {
  const entries = await getRecentEntries();
  return { entries, renderedAt: Date.now() };
}

export async function getRecentEntries(): Promise<MediaEntry[]> {
  const { data, error } = await supabaseBrowser
    .from("media_entries")
    .select("*")
    // Hidden (shelved) entries never reach the live canvas. There's no cap:
    // every unshelved entry is on the mat, so the shelf is the only way to
    // take something off it.
    .is("shelved_at", null)
    .order("logged_at", { ascending: false });

  if (error) throw error;
  return groupRewatches(data ?? []);
}
