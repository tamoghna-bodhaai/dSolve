import { SavedSolution } from "./SavedSolution";

/**
 * A saved solution at its own URL, so the browser's own back and forward
 * buttons move between the archive and a solve.
 *
 * The record itself is read from IndexedDB in the client component below —
 * there is no server-side store to query, so this page only carries the id
 * across the boundary.
 */
export default async function Page({ params }: PageProps<"/s/[id]">) {
  const { id } = await params;
  return <SavedSolution id={id} />;
}
