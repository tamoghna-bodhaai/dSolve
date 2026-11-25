"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { MathInline } from "@/components/MathMarkdown";
import styles from "./landing.module.css";

const PREVIEW_INTERVAL_MS = 6500;

function usePreviewCycle(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [canAnimate, setCanAnimate] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setCanAnimate(!motion.matches && !document.hidden);
    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);

    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio >= 0.5), { threshold: 0.5 });
    observer.observe(element);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  useEffect(() => {
    if (!playing || !canAnimate || !inView || hovered) return;
    const timer = window.setInterval(() => setActive((index) => (index + 1) % count), PREVIEW_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [canAnimate, count, hovered, inView, playing]);

  return {
    active,
    playing,
    pause: () => setPlaying(false),
    select: (index: number) => {
      setPlaying(false);
      setActive(index);
    },
    container: {
      ref,
      onPointerEnter: (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === "mouse") setHovered(true);
      },
      onPointerLeave: () => setHovered(false),
    },
  };
}

const explanations = [
  {
    label: "Explain simpler",
    context: "Step 2 · Set each factor to zero",
    prompt: "Why set each factor to zero?",
    reply: "Two numbers can multiply to zero only if at least one is zero. So find the x that makes the first bracket zero, then the x that makes the second bracket zero.",
  },
  {
    label: "Go deeper",
    context: "Step 2 · Set each factor to zero",
    prompt: "Why does this give every possible answer?",
    reply: "The zero-product rule covers every case. If neither factor is zero, their product cannot be zero. Once both factors have been checked, there are no other roots.",
  },
  {
    label: "Ask a doubt",
    context: "Example custom question",
    prompt: "Could I use the quadratic formula instead?",
    reply: "Yes. The discriminant is 25 − 24 = 1, so the formula gives (5 ± 1) ÷ 2. You get the same two roots: 2 and 3.",
  },
];

export function DoubtPreview() {
  const cycle = usePreviewCycle(explanations.length);
  const { active } = cycle;
  const replyId = useId();

  return (
    <div className={styles.doubtPreview} {...cycle.container}>
      <div className={styles.studyControls} role="group" aria-label="Ways to ask for help" onFocusCapture={cycle.pause}>
        {explanations.map(({ label }, index) => (
          <button key={label} type="button" aria-pressed={index === active} aria-controls={replyId} onClick={() => cycle.select(index)}>
            {label}
          </button>
        ))}
      </div>
      <div className={styles.doubtReply} id={replyId} aria-live={cycle.playing ? "off" : "polite"}>
        {explanations.map(({ label, context, prompt, reply }, index) => (
          <div
            key={label}
            className={index === active ? `${styles.doubtSlide} ${styles.previewContent}` : styles.doubtSlide}
            aria-hidden={index !== active}
          >
            <p className={styles.demoMeta}>{context}</p>
            <p className={styles.demoPrompt}>{prompt}</p>
            <p>{reply}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

type SampleQuestion = {
  equation: string;
  spokenEquation: string;
  options: readonly [string, string];
  spokenOptions: readonly [string, string];
  correct: 0 | 1;
  explanation: string;
};

const practiceSets = {
  "Warm-up": [
    {
      equation: String.raw`\int_0^2 x\,dx`,
      spokenEquation: "the integral from zero to two of x",
      options: ["2", "4"],
      spokenOptions: ["2", "4"],
      correct: 0,
      explanation: String.raw`Use the antiderivative $x^2/2$ and evaluate it from $0$ to $2$.`,
    },
    {
      equation: String.raw`\int_0^1 3x^2\,dx`,
      spokenEquation: "the integral from zero to one of three x squared",
      options: ["3", "1"],
      spokenOptions: ["3", "1"],
      correct: 1,
      explanation: String.raw`The antiderivative is $x^3$, so the integral is $1^3-0^3=1$.`,
    },
  ],
  "Standard": [
    {
      equation: String.raw`\int_0^1 \frac{2x}{1+x^2}\,dx`,
      spokenEquation: "the integral from zero to one of two x divided by the quantity one plus x squared",
      options: [String.raw`\ln 2`, String.raw`\tfrac12`],
      spokenOptions: ["Natural log of 2", "One half"],
      correct: 0,
      explanation: String.raw`Substitute $u=1+x^2$ to get $\int_1^2 \frac{1}{u}\,du=\ln 2$.`,
    },
    {
      equation: String.raw`\int_0^{\pi/2} \sin x\cos x\,dx`,
      spokenEquation: "the integral from zero to pi over two of sine x times cosine x",
      options: [String.raw`\tfrac14`, String.raw`\tfrac12`],
      spokenOptions: ["One quarter", "One half"],
      correct: 1,
      explanation: String.raw`Substitute $u=\sin x$. Then integrate $u$ from $0$ to $1$.`,
    },
  ],
  "Challenging": [
    {
      equation: String.raw`\int_0^1 xe^x\,dx`,
      spokenEquation: "the integral from zero to one of x times e to the power of x",
      options: ["e-1", "1"],
      spokenOptions: ["e minus 1", "1"],
      correct: 1,
      explanation: String.raw`Integration by parts gives the antiderivative $(x-1)e^x$. Its values at $1$ and $0$ are $0$ and $-1$.`,
    },
    {
      equation: String.raw`\int_1^e \ln x\,dx`,
      spokenEquation: "the integral from one to e of the natural log of x",
      options: ["1", "e-1"],
      spokenOptions: ["1", "e minus 1"],
      correct: 0,
      explanation: String.raw`Integration by parts gives $x\ln x-x$. Its values at $e$ and $1$ are $0$ and $-1$.`,
    },
  ],
} satisfies Record<string, SampleQuestion[]>;

type Level = keyof typeof practiceSets;
const levels = Object.keys(practiceSets) as Level[];

export function PracticePreview() {
  const cycle = usePreviewCycle(levels.length);
  const level = levels[cycle.active];
  const panelId = useId();

  return (
    <div className={styles.practicePreview} {...cycle.container}>
      <div className={styles.practiceSettings}>
        <p className={styles.demoMeta}>Sample test · Integration</p>
        <div className={styles.studyControls} role="group" aria-label="Sample test difficulty" onFocusCapture={cycle.pause}>
          {levels.map((item, index) => (
            <button
              key={item}
              type="button"
              aria-pressed={level === item}
              aria-controls={panelId}
              onClick={() => cycle.select(index)}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div id={panelId} onFocusCapture={cycle.pause}>
        <SampleTest key={level} questions={practiceSets[level]} onAttempt={cycle.pause} />
      </div>
    </div>
  );
}

function SampleTest({ questions, onAttempt }: { questions: SampleQuestion[]; onAttempt: () => void }) {
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const answerGroup = useId();
  const question = questions[index];
  const correct = choice === question?.correct;

  function reset() {
    setIndex(0);
    setChoice(null);
    setChecked(false);
    setScore(0);
  }

  if (!question) {
    return (
      <div className={styles.practiceCard}>
        <p className={styles.demoMeta}>Sample test complete</p>
        <p className={styles.practiceScore} role="status">{score} of {questions.length} correct</p>
        <button className={styles.studyAction} type="button" onClick={reset}>Try again</button>
      </div>
    );
  }

  return (
    <div className={`${styles.practiceCard} ${styles.previewContent}`}>
      <p className={styles.demoMeta}>Question {index + 1} of {questions.length}</p>
      <fieldset disabled={checked}>
        <legend aria-label={`Evaluate ${question.spokenEquation}`}>Evaluate <MathInline>{`$${question.equation}$`}</MathInline>.</legend>
        {question.options.map((option, answerIndex) => (
          <label key={option}>
            <input
              type="radio"
              name={answerGroup}
              aria-label={question.spokenOptions[answerIndex]}
              checked={choice === answerIndex}
              onChange={() => {
                onAttempt();
                setChoice(answerIndex);
              }}
            />
            <MathInline>{`$${option}$`}</MathInline>
          </label>
        ))}
      </fieldset>
      <p className={styles.feedback} aria-live="polite">
        {checked && <>
          {correct ? "Correct. " : <>Correct answer: <MathInline>{`$${question.options[question.correct]}$`}</MathInline>. </>}
          <MathInline>{question.explanation}</MathInline>
        </>}
      </p>
      {checked ? (
        <button
          className={styles.studyAction}
          type="button"
          onClick={() => {
            setIndex(index + 1);
            setChoice(null);
            setChecked(false);
          }}
        >
          {index + 1 === questions.length ? "See results" : "Next question"}
        </button>
      ) : (
        <button
          className={styles.studyAction}
          type="button"
          disabled={choice === null}
          onClick={() => {
            setChecked(true);
            if (correct) setScore(score + 1);
          }}
        >
          Check answer
        </button>
      )}
    </div>
  );
}
