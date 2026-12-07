import type { H3Event } from "h3";
import { serverSupabaseServiceRole, serverSupabaseUser } from "#supabase/server";

export const ADMIN_EMAIL = "johnkomarnickicontact@gmail.com";

/**
 * Who may trigger model runs: the scheduler (?key=NFL_CRON_SECRET), the admin
 * signed in on the website (cookie session), or the admin signed in on the
 * iOS app (Supabase access token in `Authorization: Bearer …`).
 *
 * Matches the existing behavior of the model endpoints: when no
 * NFL_CRON_SECRET is configured (local dev), the check is skipped.
 */
export async function assertModelAdmin(event: H3Event): Promise<void> {
  const config = useRuntimeConfig();
  const secret = config.nflCronSecret as string | undefined;
  if (!secret) return;
  if (getQuery(event).key === secret) return;
  if (await isAdminRequest(event)) return;
  throw createError({ statusCode: 403, statusMessage: "Admin only" });
}

/** True when the request comes from the admin account (cookie or bearer token). */
export async function isAdminRequest(event: H3Event): Promise<boolean> {
  const auth = getHeader(event, "authorization");
  if (auth?.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    const client = await serverSupabaseServiceRole(event);
    const { data } = await client.auth.getUser(token);
    if (data.user?.email === ADMIN_EMAIL) return true;
  }
  const user = await serverSupabaseUser(event).catch(() => null);
  return user?.email === ADMIN_EMAIL;
}
