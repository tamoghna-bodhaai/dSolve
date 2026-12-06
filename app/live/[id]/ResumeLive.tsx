"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { LiveSession } from "@/components/live/LiveSession";
import { type SolveRecord, getSolve } from "@/lib/history";

export function ResumeLive({ id }: { id: string }) {
  const router = useRouter();
  const [record, setRecord] = useState<SolveRecord | null | "missing">(null);

  useEffect(() => {
    let gone = false;
    void getSolve(id).then((r) => {
      if (gone) return;
      // Already open: there is nothing left to work towards here.
      if (r && !r.locked) router.replace(`/s/${id}`);
      else setRecord(r ?? "missing");
    });
    return () => {
      gone = true;
    };
  }, [id, router]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader />
      {record === null ? (
        <p className="eyebrow pulsing py-8">Opening</p>
      ) : record === "missing" ? (
        <p className="font-sans text-sm text-ink">
          This question isn&apos;t in your account.{" "}
          <Link href="/live" className="font-medium text-work hover:underline">
            Start a new live session
          </Link>
        </p>
      ) : (
        <LiveSession solveId={record.id} classification={record.classification} />
      )}
    </main>
  );
}
