import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { isLoopbackUrl } from "./bootstrap-lib.mjs";

const status = execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const { API_URL: url, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceKey, MAILPIT_URL: mailpit } = JSON.parse(status);
assert(isLoopbackUrl(url) && isLoopbackUrl(mailpit), "Este teste exige Supabase e Mailpit locais.");

const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const admin = createClient(url, serviceKey, { auth });
const client = () => createClient(url, anonKey, { auth });
const suffix = crypto.randomUUID();
const email = `account-beta-${suffix}@lab.local`;
const legacyPassword = "OldBeta1";
const fixturePassword = "AccountSmoke123!";
const updatedPassword = "AccountNew123!";
const recoveredPassword = "AccountRecovery123!";
let userId;
let feedbackId;

function check({ data, error }) {
  if (error) throw error;
  return data;
}

function localQuery(query) {
  // Passwords and users in these SQL statements belong only to the disposable fixture.
  execFileSync("supabase", ["db", "query", query], { stdio: ["ignore", "ignore", "pipe"] });
}

async function getMail(recipient, subject) {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    const list = await fetch(`${mailpit}/api/v1/messages`).then((response) => response.json());
    const message = list.messages?.find((item) => item.Subject.includes(subject) && item.To.some((entry) => entry.Address === recipient));
    if (message) return fetch(`${mailpit}/api/v1/message/${message.ID}`).then((response) => response.json());
    await delay(400);
  }
  throw new Error("Mensagem de teste não encontrada no Mailpit.");
}

async function deleteAccount(accessToken, password, confirm = true) {
  const response = await fetch(`${url}/functions/v1/delete-account`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ password, confirm }),
  });
  return { status: response.status, body: await response.json() };
}

try {
  const { user } = check(await admin.auth.admin.inviteUserByEmail(email, {
    data: { lab_acronym: "Beta", lab_name: "Lab Manager", invitation_role_label: "Pesquisador" },
  }));
  userId = user.id;
  const invite = await getMail(email, "Convite");
  const inviteToken = invite.HTML.match(/token_hash=([a-f0-9]+)/i)?.[1];
  assert(inviteToken, "O convite deve chegar ao Mailpit com um token.");
  const authenticated = client();
  check(await authenticated.auth.verifyOtp({ token_hash: inviteToken, type: "invite" }));
  assert((await authenticated.auth.updateUser({ password: "Short123" })).error, "Convites também exigem 12 caracteres.");
  check(await authenticated.auth.updateUser({ password: fixturePassword }));
  check(await admin.from("profiles").insert({ id: userId, full_name: "Conta de teste", email, role: "researcher" }));
  check(await admin.from("profile_private_data").insert({ profile_id: userId }));
  check(await authenticated.auth.signOut());
  assert.match(userId, /^[a-f0-9-]{36}$/);
  localQuery(`update auth.users set encrypted_password = extensions.crypt('${legacyPassword}', extensions.gen_salt('bf')) where id = '${userId}'`);
  check(await authenticated.auth.signInWithPassword({ email, password: legacyPassword }));

  assert((await authenticated.auth.updateUser({ password: updatedPassword })).error, "Troca exige a senha atual.");
  const wrongPassword = await authenticated.auth.updateUser({ password: updatedPassword, current_password: "wrong-password" });
  assert.equal(wrongPassword.error?.code, "current_password_invalid");
  check(await authenticated.auth.updateUser({ password: updatedPassword, current_password: legacyPassword }));
  check(await authenticated.auth.signOut({ scope: "global" }));
  assert((await authenticated.auth.signInWithPassword({ email, password: legacyPassword })).error);
  const oldSession = check(await authenticated.auth.signInWithPassword({ email, password: updatedPassword })).session;

  const recovery = client();
  const expiredLink = check(await admin.auth.admin.generateLink({ type: "recovery", email })).properties.hashed_token;
  localQuery(`update auth.users set recovery_sent_at = now() - interval '4 days' where id = '${userId}'`);
  assert((await recovery.auth.verifyOtp({ token_hash: expiredLink, type: "recovery" })).error, "O Auth rejeita um link expirado.");
  check(await recovery.auth.resetPasswordForEmail(email));
  const message = await getMail(email, "Redefinir senha");
  const recoveryToken = message.HTML.match(/\/recuperar-senha#token_hash=([a-f0-9]+)/i)?.[1];
  assert(recoveryToken, "A recuperação deve chegar ao Mailpit com o token no fragmento.");
  assert((await recovery.auth.verifyOtp({ token_hash: "token-invalido", type: "recovery" })).error);
  check(await recovery.auth.verifyOtp({ token_hash: recoveryToken, type: "recovery" }));
  assert((await client().auth.verifyOtp({ token_hash: recoveryToken, type: "recovery" })).error, "O link de recuperação é de uso único.");
  check(await recovery.auth.updateUser({ password: recoveredPassword }));
  check(await recovery.auth.signOut({ scope: "global" }));
  assert((await client().auth.refreshSession({ refresh_token: oldSession.refresh_token })).error, "A sessão anterior deve ser revogada.");

  const current = client();
  const session = check(await current.auth.signInWithPassword({ email, password: recoveredPassword })).session;
  const photoPath = `${userId}/fixture.jpg`;
  const blob = new Blob([new Uint8Array([255, 216, 255, 217])], { type: "image/jpeg" });
  check(await current.storage.from("avatars").upload(photoPath, blob));
  check(await current.storage.from("feedback-photos").upload(photoPath, blob));
  const feedback = check(await admin.from("feedback_reports").insert({
    created_by: userId, kind: "suggestion", message: "Histórico preservado", photo_paths: [photoPath],
  }).select("id").single());
  feedbackId = feedback.id;

  assert.equal((await deleteAccount(session.access_token, recoveredPassword, false)).status, 400);
  assert.equal((await deleteAccount(session.access_token, "wrong-password")).status, 403);
  const deletion = await deleteAccount(session.access_token, recoveredPassword);
  assert.equal(deletion.status, 202, JSON.stringify(deletion.body));
  const profile = check(await admin.from("profiles").select("is_active,auth_user_id,full_name").eq("id", userId).single());
  assert.deepEqual(profile, { is_active: false, auth_user_id: null, full_name: "Conta excluída" });
  const historical = check(await admin.from("feedback_reports").select("created_by,message,photo_paths").eq("id", feedbackId).single());
  assert.equal(historical.created_by, null);
  assert.equal(historical.message, "Histórico preservado");
  assert.notEqual(historical.photo_paths[0], photoPath);
  const sharedPhoto = check(await admin.storage.from("feedback-photos").download(historical.photo_paths[0]));
  assert.equal(sharedPhoto.size, blob.size);
  assert((await admin.storage.from("avatars").download(photoPath)).error, "O avatar deve ser excluído.");
  assert((await admin.auth.admin.getUserById(userId)).error, "A identidade do Auth deve ser removida.");

  const staleClient = createClient(url, anonKey, { auth, accessToken: async () => session.access_token });
  assert.deepEqual(check(await staleClient.from("profiles").select("id").limit(1)), []);
  assert((await staleClient.storage.from("avatars").upload(photoPath, blob)).error, "Tokens antigos não podem gravar arquivos.");
  console.log("Convite, troca de senha, recuperação, revogação de sessões e exclusão passaram.");
} finally {
  if (feedbackId) {
    const { data } = await admin.from("feedback_reports").select("photo_paths").eq("id", feedbackId).maybeSingle();
    if (data?.photo_paths?.length) await admin.storage.from("feedback-photos").remove(data.photo_paths);
    await admin.from("feedback_reports").delete().eq("id", feedbackId);
  }
  if (userId) {
    const fixturePath = `${userId}/fixture.jpg`;
    await admin.storage.from("avatars").remove([fixturePath]);
    await admin.storage.from("feedback-photos").remove([fixturePath]);
    await admin.from("profiles").delete().eq("id", userId);
    await admin.auth.admin.deleteUser(userId);
    await admin.rpc("finish_account_deletion", { p_user_id: userId });
    await admin.from("profiles").delete().eq("id", userId);
  }
}
