import Canvas from "@/components/Canvas";
import { getMat } from "@/lib/supabase/queries";

// Cached, not rendered per request: visitors get the mat straight from the
// cache instead of waiting on the database. Rebuilt at most hourly (that only
// matters for NEW badges expiring), and straight away after any admin write
// (refreshMat in the sync, position and shelve routes).
export const revalidate = 3600;

export default async function Home() {
  const { entries, renderedAt } = await getMat();
  return <Canvas entries={entries} renderedAt={renderedAt} />;
}
