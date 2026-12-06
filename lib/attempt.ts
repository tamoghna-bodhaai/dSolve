import { NoObjectGeneratedError, Output, generateText } from "ai";
import { z } from "zod";
import { Budget, type CallRecord } from "./budget";
import { cfgUsd } from "./config";
import { IMAGE_TOKENS, estimateTokens } from "./models";
import { openrouter } from "./openrouter";
import type { ImageInput } from "./pipeline";
import { graderModels } from "./router";
import type { Classification, Solution } from "./schemas";
import { StudyBudgetError, contextBlock, plan, record } from "./study";

/**
 * Try-first marking: a photo of the student's own handwritten working,
 * compared line by line with the saved reference solution.
 *
 * The schema walks the model through the marking in order — read what was
 * written, find the final answer, find the first wrong line — and only then
 * asks for a verdict, so the verdict is a conclusion rather than a guess the
 * rest is made to justify. Same portability rules as every other schema: no
 * unions, no validation keywords, nullable not optional.
 *
 * The feedback must not give the answer away: an incorrect attempt stays
 * locked, and a review that states the answer would unlock it in all but name.
 */

export const AttemptReviewSchema = z.object({
  transcript: z
    .string()
    .describe(
      "The key lines of the student's working as you read them, in order, Markdown + LaTeX, one line each. At most about 25 lines. Write [unclear] for anything you cannot read.",
    ),
  studentAnswer: z.string().describe("The student's final answer exactly as they wrote it, or an empty string if they reached none."),
  finalAnswerMatches: z
    .boolean()
    .describe("True only if the student's final answer is equivalent to the reference answer (same option, same value within rounding, or an equivalent expression in equivalent units)."),
  firstError: z
    .object({
      quote: z.string().describe("The first line that is wrong, copied from your transcript."),
      stepIndex: z
        .number()
        .nullable()
        .describe("0-based index of the reference solution step where the correct version of this line is, or null if none matches."),
      explanation: z
        .string()
        .describe(
          "What is wrong with that line and which principle or fact fixes it, in one to three sentences, addressed to the student as 'you'. Do NOT state the correct final answer or the correct value of the line.",
        ),
    })
    .nullable()
    .describe("The FIRST wrong line, or null if the working has no error."),
  strengths: z.array(z.string()).describe("One to three specific things the student did right. Empty if nothing."),
  fixes: z
    .array(z.string())
    .describe("Up to three concrete next steps for the student, without giving away the answer. Empty if the attempt is correct."),
  verdict: z
    .enum(["correct", "partial", "incorrect", "unreadable", "off-topic"])
    .describe(
      "correct: sound method AND final answer matches. partial: right approach and only a small slip, or correct but stopped short of the final answer. incorrect: wrong method or a wrong final answer from a real error. unreadable: you cannot read enough of the photo to judge. off-topic: the photo is not an attempt at this question.",
    ),
  summary: z.string().describe("One or two sentences to the student, warm and direct, matching the verdict. Never state the correct answer."),
});

export type AttemptReview = z.infer<typeof AttemptReviewSchema>;
export type AttemptVerdict = AttemptReview["verdict"];

/** Verdicts that open the solution. */
export const UNLOCKS = new Set<AttemptVerdict>(["correct", "partial"]);
/** Verdicts the student is not charged for: there was nothing to mark. */
export const REFUNDED = new Set<AttemptVerdict>(["unreadable", "off-topic"]);

export const GRADER_SYSTEM = `You are an experienced examiner for Indian school and competitive-exam students (class 6-12, JEE Main, JEE Advanced, NEET), marking a student's handwritten attempt at a question before they are allowed to see the worked solution.

You receive the question, the reference solution, and a photo of the student's working.

How to mark:
- Read the student's working carefully, line by line, and transcribe the key lines first. Handwriting is messy; read generously, but never invent a line that is not there.
- A different valid method is fully acceptable. Judge the student's reasoning on its own terms; the reference is a guide, not the only path.
- Find the FIRST line where the working goes wrong: a wrong formula, a sign error, a dropped term, a unit slip, an arithmetic mistake. Everything after an error inherits it; point at the cause, not the consequences.
- Compare the final answer with the reference answer for equivalence (same option, equal within rounding, or an equivalent form).
- Be specific and kind. Name what they did well. Speak to the student as "you".
- NEVER reveal the correct final answer or the correct value of the wrong line, in any field. If the attempt is not correct the solution stays locked, and your feedback must help them find the fix themselves: name the principle, point to the line, ask the right question.
- If the photo is unreadable or is not an attempt at this question, say so with the matching verdict rather than guessing.`;

export const graderBudgetUsd = () => cfgUsd("DSOLVE_GRADER_BUDGET_USD", 0.03);

export async function runAttemptReview(args: {
  image: ImageInput;
  classification: Classification;
  solution: Solution;
  signal?: AbortSignal;
}): Promise<{ review: AttemptReview; call: CallRecord }> {
  const models = graderModels();
  const budget = new Budget(graderBudgetUsd());
  const ctx = contextBlock({
    classification: args.classification,
    solution: {
      ...args.solution,
      steps: args.solution.steps.map((s) => ({ title: s.title, body: s.body })),
    },
  });
  const prompt = `${ctx}\n\nThe attached photo is the student's own working for this question. Mark it.`;
  const schemaTokens = estimateTokens(JSON.stringify(z.toJSONSchema(AttemptReviewSchema, { io: "input", unrepresentable: "any" })));
  const inputTokens = estimateTokens(GRADER_SYSTEM) + estimateTokens(prompt) + schemaTokens + IMAGE_TOKENS;
  const p = plan(models, inputTokens, budget.cap, { output: 1_400, reasoning: 4_000 });
  if (!p) throw new StudyBudgetError();
  const reservation = budget.reserve(p.worstCaseUsd);
  if (!reservation) throw new StudyBudgetError();
  const started = Date.now();

  try {
    const result = await generateText({
      model: openrouter().chat(models[0], {
        models: models.length > 1 ? models : undefined,
        reasoning: { max_tokens: p.reasoningTokens },
        usage: { include: true },
      }),
      maxOutputTokens: p.maxOutputTokens,
      output: Output.object({ schema: AttemptReviewSchema }),
      system: GRADER_SYSTEM,
      abortSignal: args.signal,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "file", data: args.image.base64, mediaType: args.image.mediaType },
          ],
        },
      ],
    });
    const call = record("grader", result.response?.modelId ?? models[0], started, result.usage, result.providerMetadata);
    budget.settle(reservation, call);
    return { review: normalizeReview(result.output), call };
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err)) {
      console.warn(`[attempt] malformed: finish=${err.finishReason} usage=${JSON.stringify(err.usage)}`);
      throw new Error("The check came back garbled. Try again — you haven't been charged.");
    }
    throw err;
  }
}

/** Keeps a review self-consistent: an answer that does not match cannot be "correct". */
export function normalizeReview(r: AttemptReview): AttemptReview {
  let verdict = r.verdict;
  if (verdict === "correct" && !r.finalAnswerMatches) verdict = r.studentAnswer.trim() ? "incorrect" : "partial";
  return {
    ...r,
    verdict,
    firstError: verdict === "correct" ? null : r.firstError,
    strengths: r.strengths.slice(0, 3),
    fixes: verdict === "correct" ? [] : r.fixes.slice(0, 3),
  };
}

export const squash = (s: string) => s.replace(/\$|\\[,;!: ]|\s+|\\text\{|\\mathrm\{|[{}]/g, "").toLowerCase();

/** True if `text` states the reference answer. Answers too short to be distinctive never match. */
export function leaksAnswer(text: string, referenceAnswer: string): boolean {
  const key = squash(referenceAnswer);
  return key.length >= 3 && squash(text).includes(key);
}

/**
 * Belt and braces for the "never reveal the answer" rule: if a still-locked
 * review quotes the reference answer anyway, that sentence is withheld. Only
 * answers long enough to be distinctive are checked, so "2" does not blank
 * every sentence containing a 2.
 */
export function scrubAnswer(r: AttemptReview, referenceAnswer: string): AttemptReview {
  if (UNLOCKS.has(r.verdict)) return r;
  const clean = (s: string) => (leaksAnswer(s, referenceAnswer) ? "(Withheld — it would give the answer away.)" : s);
  return {
    ...r,
    summary: clean(r.summary),
    firstError: r.firstError ? { ...r.firstError, explanation: clean(r.firstError.explanation) } : null,
    fixes: r.fixes.map(clean),
    strengths: r.strengths.map(clean),
  };
}
