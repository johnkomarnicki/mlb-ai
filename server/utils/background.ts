import type { H3Event } from "h3";

/**
 * Keep work running after the response is sent.
 *
 * On Vercel the function is frozen once it responds unless the work is
 * registered with the platform's waitUntil (what @vercel/functions'
 * waitUntil does under the hood). Nitro's node preset doesn't wire that up,
 * so look for Vercel's request context directly and fall back to Nitro's own
 * event.waitUntil elsewhere (Heroku, local dev: the process just keeps going).
 * Either way the work is still bound by the function's maxDuration.
 */
export function runInBackground(event: H3Event, work: Promise<unknown>): void {
  const ctx = (globalThis as any)[Symbol.for("@vercel/request-context")]?.get?.();
  if (typeof ctx?.waitUntil === "function") {
    ctx.waitUntil(work);
    return;
  }
  (event as any).waitUntil?.(work);
}
