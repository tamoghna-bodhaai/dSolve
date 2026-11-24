import { createOpenRouter } from "@openrouter/ai-sdk-provider";

/**
 * Server-only OpenRouter client.
 *
 * The key is read from `process.env.OPENROUTER_API_KEY` and must never reach
 * the browser — nothing in this file may be imported from a client component
 * without an API route boundary in between.
 */

export class MissingApiKeyError extends Error {
  constructor() {
    super(
      "OPENROUTER_API_KEY is not set. Copy .env.local.example to .env.local and add a key from https://openrouter.ai/keys",
    );
    this.name = "MissingApiKeyError";
  }
}

let cached: ReturnType<typeof createOpenRouter> | null = null;

export function openrouter() {
  if (cached) return cached;

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new MissingApiKeyError();

  cached = createOpenRouter({
    apiKey,
    // `strict` is correct when talking to OpenRouter itself rather than a
    // third-party OpenAI-compatible endpoint.
    compatibility: "strict",
    appName: "dSolve",
    appUrl: process.env.APP_URL ?? "http://localhost:3000",
  });

  return cached;
}

export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";
