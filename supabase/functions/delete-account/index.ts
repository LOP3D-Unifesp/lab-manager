import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { processAccountDeletion } from "../_shared/account-deletion.ts";
import { corsHeaders, getFunctionClients, jsonResponse } from "../_shared/invitations.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);

  const clients = getFunctionClients(request);
  if ("error" in clients) return clients.error;
  const { authClient, adminClient, accessToken } = clients;
  const { data: auth, error: authError } = await authClient.auth.getUser(accessToken);
  const user = auth?.user;
  if (authError || !user?.email) return jsonResponse({ error: "not_authenticated" }, 401);
  const { data: verified } = await authClient.auth.getClaims(accessToken);
  const sessionId = verified?.claims.session_id;
  if (typeof sessionId !== "string") return jsonResponse({ error: "not_authenticated" }, 401);

  const payload = await request.json().catch(() => null);
  const password: unknown = payload?.password;
  if (payload?.confirm !== true || typeof password !== "string" || !password || password.length > 1024) {
    return jsonResponse({ error: "confirmation_required" }, 400);
  }

  // Use a separate client for password verification so the browser session never changes.
  const verifier = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (error?.status === 429) return jsonResponse({ error: "too_many_attempts" }, 429);
  if (error || data.user?.id !== user.id) return jsonResponse({ error: "invalid_password" }, 403);
  await verifier.auth.signOut({ scope: "local" });

  const { error: beginError } = await adminClient.rpc("begin_account_deletion", {
    p_user_id: user.id,
    p_session_id: sessionId,
  });
  if (beginError) {
    if (beginError.message === "last_active_coordinator") return jsonResponse({ error: beginError.message }, 409);
    if (beginError.message === "not_authenticated") return jsonResponse({ error: beginError.message }, 401);
    if (beginError.message === "active_profile_required") return jsonResponse({ error: beginError.message }, 403);
    return jsonResponse({ error: "account_deletion_failed" }, 500);
  }

  const { error: logoutError } = await adminClient.auth.admin.signOut(accessToken, "global");
  if (logoutError) console.error("Account deletion: session revocation will be retried by Auth deletion.");
  // The hourly cleanup retries any job interrupted here or by a transient Storage failure.
  try {
    await processAccountDeletion(adminClient, user.id);
  } catch {
    console.error("Account deletion: cleanup is queued for another attempt.");
  }
  return jsonResponse({ accepted: true }, 202);
});
