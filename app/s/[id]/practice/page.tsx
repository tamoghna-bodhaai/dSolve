import { PracticePage } from "./PracticePage";

/**
 * Practice for a saved solve, on its own URL: room to work through a set
 * without the solution above it, and a page the back button returns to.
 * Like `/s/[id]`, the record is read from IndexedDB on the client.
 */
export default async function Page({ params }: PageProps<"/s/[id]/practice">) {
  const { id } = await params;
  return <PracticePage id={id} />;
}
