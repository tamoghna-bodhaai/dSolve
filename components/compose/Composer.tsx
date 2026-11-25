"use client";

import { useCallback, useEffect, useState } from "react";
import { Capture } from "@/components/Capture";
import { setTryFirstPreference, useAccount } from "@/lib/account";
import { trackClient } from "@/lib/analytics-client";
import { loadDraft, saveDraft } from "@/lib/compose-draft";
import type { PreparedImage } from "@/lib/image";
import type { SolveInput } from "@/lib/solve-input";
import { PhotoEditor } from "./PhotoEditor";
import { SolveOptions } from "./SolveOptions";
import { TypedQuestion } from "./TypedQuestion";

type Mode = "photo" | "text";

/**
 * Getting a question in, end to end: photo or typed, fixed up, steered with
 * an instruction, optionally locked for try-first, then submitted. One
 * component so the options a student set survive switching between a photo
 * and typing — which is exactly what someone does when a photo won't read.
 */
export function Composer({ onSubmit }: { onSubmit: (input: SolveInput) => void }) {
  const account = useAccount();
  const [mode, setMode] = useState<Mode>("photo");
  const [image, setImage] = useState<PreparedImage | null>(null);
  const [text, setText] = useState("");
  const [instruction, setInstruction] = useState("");
  const [tryFirst, setTryFirst] = useState(false);
  const [prefLoaded, setPrefLoaded] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);

  // Bring back whatever was here before: a peek at /history, a reload or a
  // failed solve should never cost the student their photo or their typing.
  // Read after mount, since sessionStorage does not exist on the server.
  useEffect(() => {
    const d = loadDraft();
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore after hydration */
    if (d) {
      setMode(d.mode);
      setText(d.text);
      setInstruction(d.instruction);
      setImage(d.image);
    }
    setDraftLoaded(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (draftLoaded) saveDraft({ mode, text, instruction, image });
  }, [draftLoaded, mode, text, instruction, image]);

  // The student's last try-first choice is the default for the next question.
  useEffect(() => {
    if (account && !prefLoaded) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time seed from the loaded account
      setTryFirst(account.tryFirst);
      setPrefLoaded(true);
    }
  }, [account, prefLoaded]);

  const changeTryFirst = useCallback((v: boolean) => {
    setTryFirst(v);
    void setTryFirstPreference(v);
  }, []);

  const ready = mode === "photo" ? !!image : text.trim().length >= 8;

  const submit = () => {
    if (!ready) return;
    trackClient("capture_started", { mode, try_first: tryFirst, has_instruction: instruction.trim().length > 0 });
    if (mode === "photo" && image) onSubmit({ kind: "photo", image, instruction, tryFirst });
    else onSubmit({ kind: "text", text, instruction, tryFirst });
  };

  const showOptions = (mode === "photo" && image) || mode === "text";

  return (
    <div className="flex flex-col gap-4">
      {!image ? (
        <div role="tablist" aria-label="How to add your question" className="grid grid-cols-2 gap-1 rounded-lg border border-rule bg-card p-1">
          {(["photo", "text"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-2 font-sans text-sm font-medium transition-colors ${
                mode === m ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"
              }`}
            >
              {m === "photo" ? "Photo" : "Type it"}
            </button>
          ))}
        </div>
      ) : null}

      {mode === "photo" ? (
        image ? (
          <PhotoEditor image={image} onChange={setImage} onRetake={() => setImage(null)} busy={false} />
        ) : (
          <Capture onPicked={setImage} busy={false} />
        )
      ) : (
        <TypedQuestion value={text} onChange={setText} />
      )}

      {showOptions ? (
        <div className="rise">
          <SolveOptions
            instruction={instruction}
            onInstruction={setInstruction}
            tryFirst={tryFirst}
            onTryFirst={changeTryFirst}
            onSubmit={submit}
            disabled={!ready}
          />
        </div>
      ) : null}
    </div>
  );
}
