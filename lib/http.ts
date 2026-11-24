import { AuthError } from "./auth";
import { MissingDatabaseError } from "./db";
import { clientKey } from "./ratelimit";
import { loadSettings } from "./settings";

/** JSON route plumbing: one place that turns thrown errors into responses. */

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export const jsonError = (error: string, status: number, headers?: HeadersInit) => json({ error }, status, headers);

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readJson<T = unknown>(req: Request, maxBytes = 512 * 1024): Promise<T> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new HttpError(413, "That request is too large.");
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "The request was malformed.");
  }
}

/**
 * Wraps a JSON handler: loads admin settings, maps auth/http errors to their
 * status, and hides anything unexpected behind a generic 500.
 */
export function handle<A extends unknown[]>(fn: (req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A): Promise<Response> => {
    try {
      await loadSettings();
      return await fn(req, ...rest);
    } catch (err) {
      if (err instanceof AuthError) return jsonError(err.message, err.status);
      if (err instanceof HttpError) return jsonError(err.message, err.status);
      if (err instanceof MissingDatabaseError) return jsonError("The server has no database configured.", 503);
      console.error("[api]", req.method, new URL(req.url).pathname, err);
      return jsonError("Something went wrong. Please try again.", 500);
    }
  };
}

export const ipOf = (req: Request) => clientKey(req.headers);
export const userAgentOf = (req: Request) => req.headers.get("user-agent") ?? "";
