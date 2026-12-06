import { ResumeLive } from "./ResumeLive";

/** A live session at its own URL, so a reload or a locked phone can return to it. */
export default async function Page({ params }: PageProps<"/live/[id]">) {
  const { id } = await params;
  return <ResumeLive id={id} />;
}
