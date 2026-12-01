import Canvas from "@/components/Canvas";
import { getMat } from "@/lib/supabase/queries";

// Cached like the homepage (see there), per slug.
export const revalidate = 3600;

// No slugs are built ahead of time; each is rendered on its first visit and
// then cached. Without this the route isn't cached at all.
export function generateStaticParams() {
  return [];
}

// Same page as the canvas root: the Canvas component reads the /book/<slug>
// path on mount and opens that entry's detail view directly. This route just
// needs to exist so a hard load (or refresh) of a detail link doesn't 404.
export default async function BookPage() {
  const { entries, renderedAt } = await getMat();
  return <Canvas entries={entries} renderedAt={renderedAt} />;
}
