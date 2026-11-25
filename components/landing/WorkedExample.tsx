"use client";

import Image from "next/image";
import { useId, useRef, useState, type ReactNode } from "react";
import { MathInline } from "@/components/MathMarkdown";
import { Sketch } from "./Sketch";
import styles from "./landing.module.css";

const stages = ["Photo", "Working", "Answer"] as const;
type Stage = (typeof stages)[number];

export function WorkedExample({ heading, description }: { heading: string; description: string }) {
  const [stage, setStage] = useState<Stage>("Working");
  const photoButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  return (
    <section id="sample" className={styles.hero} aria-labelledby="landing-title">
      <div className={styles.heroEntry}>
        <h1 id="landing-title">{heading}</h1>
        <p>{description}</p>
        <button
          className={styles.primary}
          type="button"
          aria-controls={panelId}
          onClick={() => {
            setStage("Photo");
            photoButton.current?.focus();
          }}
        >
          Try a sample
        </button>
      </div>
      <div className={styles.heroMedia}>
        <Image
          className={styles.notebook}
          src="/landing/notebook.webp"
          alt=""
          fill
          preload
          sizes="(max-width: 720px) 100vw, 60vw"
        />
        <div className={styles.sample}>
          <div className={styles.stages} role="group" aria-label="Sample solution stage">
            {stages.map((item) => (
              <button
                key={item}
                ref={item === "Photo" ? photoButton : undefined}
                type="button"
                aria-controls={panelId}
                aria-pressed={stage === item}
                onClick={() => setStage(item)}
              >
                {item}
              </button>
            ))}
          </div>
          <div id={panelId} className={styles.sampleBody} aria-live="polite">
            {stage === "Photo" && (
              <div className={styles.photoStage}>
                <Image
                  src="/landing/notebook.webp"
                  alt="Notebook with the handwritten equation x squared minus five x plus six equals zero"
                  fill
                  sizes="(max-width: 720px) 88vw, 36vw"
                />
              </div>
            )}
            {stage === "Working" && (
              <div className={styles.solutionWithGraph}>
                <SolutionSteps />
                <div className={styles.graph}><Sketch kind="parabola" /></div>
              </div>
            )}
            {stage === "Answer" && (
              <div className={styles.answerStage}>
                <p>Final answer</p>
                <p className={styles.answer}><MathInline>{"$x = 2 \\text{ or } x = 3$"}</MathInline></p>
                <p>Both values make the original equation equal zero.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

const steps = [
  { label: "Factorise", math: "$x^2-5x+6=(x-2)(x-3)$" },
  { label: "Set each factor to zero", math: "$x-2=0$ or $x-3=0$" },
  { label: "Solve", math: "$x=2$ or $x=3$" },
];

export function SolutionSteps({ highlight = false }: { highlight?: boolean }) {
  return (
    <div className={styles.solutionSteps}>
      <p className={styles.equation}><MathInline>{"$x^2-5x+6=0$"}</MathInline></p>
      <ol>
        {steps.map(({ label, math }, index) => (
          <li key={label}>
            <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
            <div className={highlight && index === 1 ? styles.highlight : undefined}>
              <span className={styles.stepLabel}>{label}</span>
              <MathInline className={index === 2 ? styles.answer : ""}>{math}</MathInline>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function LandingPractice() {
  const [choice, setChoice] = useState<"correct" | "retry" | null>(null);

  return (
    <div className={styles.practiceCard}>
      <fieldset>
        <legend aria-label="Solve x squared minus seven x plus twelve equals zero">
          Solve <MathInline>{"$x^2-7x+12=0$"}</MathInline>.
        </legend>
        <label>
          <input type="radio" name="landing-practice" checked={choice === "correct"} onChange={() => setChoice("correct")} />
          3 and 4
        </label>
        <label>
          <input type="radio" name="landing-practice" checked={choice === "retry"} onChange={() => setChoice("retry")} />
          2 and 6
        </label>
      </fieldset>
      <p className={styles.feedback} aria-live="polite">
        {choice === "correct" && <>Correct. <MathInline>{"$(x-3)(x-4)=0$"}</MathInline>.</>}
        {choice === "retry" && "Try again. Which two numbers multiply to 12 and add to 7?"}
      </p>
    </div>
  );
}

export function ClosingDecor({ children }: { children: ReactNode }) {
  return (
    <div className={styles.closingInner}>
      <div className={styles.closingArt} aria-hidden="true">
        <Image src="/landing/closing-note.webp" alt="" width={320} height={204} className={styles.closingNote} />
        <Image src="/landing/closing-pencil.webp" alt="" width={181} height={320} className={styles.closingPencil} />
      </div>
      {children}
    </div>
  );
}
