import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ClosingDecor, SolutionSteps, WorkedExample } from "@/components/landing/WorkedExample";
import { DoubtPreview, PracticePreview } from "@/components/landing/StudyPreview";
import styles from "@/components/landing/landing.module.css";
import { BodhaMark, LogoMark } from "@/components/Logo";
import { canPreviewLandingWithoutClerk } from "@/lib/landing-preview";

const inter = Inter({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "dSolve — photograph a question, get the working",
  description:
    "Photograph or type a maths, physics or chemistry question. Follow the working, ask about a step and practise the same idea. Class 6 to JEE and NEET.",
};

const questions = [
  {
    question: "What can I solve?",
    answer: "dSolve works through maths, physics and chemistry questions from Class 6 through JEE and NEET. Photograph a single question or a worksheet, and add instructions if you want help with a specific part.",
  },
  {
    question: "Can I type a question or fix a misread photo?",
    answer: "Yes. Type with the maths editor and live preview, or correct the text dSolve read from your photo and solve again.",
  },
  {
    question: "How are answers checked?",
    answer: "For multiple-choice and numerical questions with a single answer, a second model works out the answer independently.",
  },
  {
    question: "Can I reopen past solutions?",
    answer: "Yes. Your account keeps your solutions, follow-up questions and practice so you can revisit them later.",
  },
  {
    question: "How do credits work?",
    answer: "Your account shows the credit cost of each action. If a solve fails or the photo contains no question, the credit is returned.",
  },
];

export default async function LandingPage() {
  if (!canPreviewLandingWithoutClerk() && (await auth()).userId) redirect("/solve");

  return (
    <div className={`${styles.page} ${inter.className}`}>
      <header className={styles.header}>
        <LandingBrand />
        <Link href="/sign-in" className={styles.signIn}>Sign in</Link>
      </header>

      <main className={styles.main}>
        <WorkedExample
          heading="Snap it. See how it’s solved."
          description="Photograph a maths, physics or chemistry question and follow the working, step by step."
        />

        <section className={`${styles.section} ${styles.stepHelp}`} aria-labelledby="step-help-title">
          <div className={styles.helpMedia} aria-hidden="true">
            <div className={styles.helpSample}><SolutionSteps highlight /></div>
          </div>
          <div className={styles.helpCopy}>
            <h2 id="step-help-title">Get help with any step</h2>
            <p>Ask dSolve to explain a step more simply, show more detail, or answer your own question about the solution.</p>
            <DoubtPreview />
          </div>
        </section>

        <section className={`${styles.section} ${styles.practice}`} aria-labelledby="practice-title">
          <div className={styles.practiceCopy}>
            <h2 id="practice-title">Practise similar questions</h2>
            <p>Make a practice test on the same topic. Choose the difficulty, question type, and number of questions. See how you did after each answer.</p>
            <div className={styles.tryFirst}>
              <h3>Try it first</h3>
              <p>Submit your working for a hint before you see the solution.</p>
            </div>
          </div>
          <PracticePreview />
        </section>

        <section id="faq" className={`${styles.section} ${styles.faq}`} aria-labelledby="faq-title">
          <h2 id="faq-title">Good to know</h2>
          {questions.map(({ question, answer }) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </section>

        <section className={styles.closing} aria-labelledby="closing-title">
          <ClosingDecor>
            <h2 id="closing-title">Bring the question you’re stuck on.</h2>
            <Link href="/sign-in" className={styles.primary}>Sign in to solve</Link>
          </ClosingDecor>
        </section>
      </main>

      <footer className={styles.footer}>
        <LandingBrand />
        <nav aria-label="Footer">
          <a href="#sample">How it works</a>
          <a href="#faq">FAQ</a>
        </nav>
      </footer>
    </div>
  );
}

/** Logo, wordmark, and the parent-company credit — same in header and footer. */
function LandingBrand() {
  return (
    <Link href="/" className={styles.lockup}>
      <LogoMark className={styles.brandMark} />
      <span className={styles.lockupText}>
        <span className={styles.brand}><span>d</span>Solve</span>
        <span className={styles.parent}>
          by
          <BodhaMark className={styles.parentMark} />
          <strong>Bodha AI</strong>
        </span>
      </span>
    </Link>
  );
}
