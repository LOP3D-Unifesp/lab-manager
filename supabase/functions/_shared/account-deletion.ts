import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type DeletionFile = { bucket: string; path: string; shared: boolean };

async function removeOrTransferFile(admin: SupabaseClient, userId: string, file: DeletionFile) {
  const storage = admin.storage.from(file.bucket);
  if (file.shared) {
    // Keep the task folder for its access policy. Other buckets use a neutral folder.
    const folder = file.bucket === "task-attachments" ? file.path.split("/")[0] : "historico";
    const extension = file.path.split(".").at(-1);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}/${file.path}`));
    const name = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const copyPath = `${folder}/${name}.${extension}`;
    const { error: copyError } = await storage.copy(file.path, copyPath);
    // The previous attempt may have copied the file before recording the new path.
    if (copyError && !["Duplicate", "ResourceAlreadyExists", "409"].includes(String(copyError.code ?? copyError.statusCode))) {
      throw copyError;
    }
    const { error: linkError } = await admin.rpc("relink_account_deletion_file", {
      p_user_id: userId, p_bucket: file.bucket, p_path: file.path, p_copy: copyPath,
    });
    if (linkError) throw linkError;
  }
  const { error } = await storage.remove([file.path]);
  if (error) throw error;
}

export async function processAccountDeletion(admin: SupabaseClient, userId?: string) {
  const { data: claimedId, error: claimError } = await admin.rpc("claim_account_deletion", {
    p_user_id: userId ?? null,
  });
  if (claimError) throw claimError;
  if (!claimedId) return false;

  const { data, error: listError } = await admin.rpc("list_account_deletion_files", {
    p_user_id: claimedId,
  });
  if (listError) throw listError;
  const files: DeletionFile[] = data ?? [];
  for (const file of files) await removeOrTransferFile(admin, claimedId, file);
  // Another run picks up large accounts in batches.
  if (files.length === 20) return true;

  const { error: deleteError } = await admin.auth.admin.deleteUser(claimedId, false);
  if (deleteError && deleteError.code !== "user_not_found") throw deleteError;
  const { error: finishError } = await admin.rpc("finish_account_deletion", { p_user_id: claimedId });
  if (finishError) throw finishError;
  return true;
}
