import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { FunctionsHttpError } from "@supabase/supabase-js";

import { useT } from "../../i18n";
import { MIN_PASSWORD_LENGTH } from "../../lib/accountSecurity";
import { supabase } from "../../lib/supabaseClient";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { PasswordInput } from "../ui/PasswordInput";

export function AccountSecurityActions() {
  const t = useT();
  const navigate = useNavigate();
  const [action, setAction] = useState<"password" | "delete" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [error, setError] = useState("");
  const deleting = action === "delete";
  const title = t(deleting ? "security.delete" : "security.change");

  function close() {
    if (submitting || passwordChanged) return;
    setError("");
    setAction(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Modal events follow the React tree even when rendered in a portal.
    event.stopPropagation();
    if (!supabase || submitting) return;
    const fields = new FormData(event.currentTarget);
    const currentPassword = String(fields.get("currentPassword") ?? "");
    const newPassword = String(fields.get("newPassword") ?? "");
    setError("");
    setSubmitting(true);
    try {
      if (deleting) {
        const { data, error: deletionError } = await supabase.functions.invoke("delete-account", {
          body: { password: currentPassword, confirm: fields.get("confirm") === "on" },
        });
        if (deletionError || !data?.accepted) {
          const response = deletionError instanceof FunctionsHttpError ? deletionError.context as Response : null;
          const failure = await response?.json().catch(() => null);
          const messages = {
            invalid_password: "security.invalidPassword",
            last_active_coordinator: "security.lastCoordinator",
            not_authenticated: "security.sessionExpired",
            too_many_attempts: "security.tryLater",
          } as const;
          const code = failure?.error as keyof typeof messages;
          setError(t(Object.prototype.hasOwnProperty.call(messages, code) ? messages[code] : "security.deleteError"));
          return;
        }
        await supabase.auth.signOut({ scope: "local" });
      } else {
        if (!passwordChanged) {
          if (newPassword !== fields.get("confirmation")) {
            setError(t("signup.errPasswordMismatch"));
            return;
          }
          const { error: updateError } = await supabase.auth.updateUser({
            password: newPassword,
            current_password: currentPassword,
          });
          if (updateError) {
            const code = String(updateError.code ?? "");
            setError(t(
              code === "same_password" ? "security.samePassword"
                : code === "current_password_invalid" ? "security.invalidPassword"
                  : updateError.status === 429 ? "security.tryLater" : "security.passwordError",
            ));
            return;
          }
          setPasswordChanged(true);
        }
        const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
        if (signOutError) {
          setError(t("security.signOutRetry"));
          return;
        }
      }
      navigate("/login", { replace: true, state: { accountNotice: deleting ? "deleted" : "password" } });
    } catch {
      setError(t(deleting ? "security.deleteError" : "security.passwordError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="mt-5 flex flex-col items-start gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" onClick={() => setAction("password")}>{t("security.change")}</Button>
        <Button type="button" variant="ghostDanger" onClick={() => setAction("delete")}>{t("security.delete")}</Button>
      </div>
      {action ? (
        <Modal title={title} description={deleting ? t("security.deleteEffects") : undefined} onClose={close} trackInputs={false}>
          <form className="grid gap-4" onSubmit={handleSubmit}>
            {!passwordChanged ? (
              <label className="grid gap-2 font-semibold">
                {t("security.currentPassword")}
                <PasswordInput name="currentPassword" autoComplete="current-password" required disabled={submitting} />
              </label>
            ) : null}
            {deleting ? (
              <label className="flex items-start gap-2">
                <input type="checkbox" name="confirm" required disabled={submitting} className="mt-1" />
                {t("security.confirmDeletion")}
              </label>
            ) : !passwordChanged ? <NewPasswordFields disabled={submitting} /> : null}
            {error ? <p className="text-danger" role="alert">{error}</p> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={close} disabled={submitting || passwordChanged}>{t("common.cancel")}</Button>
              <Button type="submit" variant={deleting ? "danger" : "primary"} disabled={submitting}>
                {submitting ? t("common.saving") : passwordChanged ? t("common.signOut") : title}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}

export function NewPasswordFields({ disabled }: { disabled: boolean }) {
  const t = useT();
  return (
    <>
      <label className="grid gap-2 font-semibold">
        {t("security.newPassword")}
        <PasswordInput name="newPassword" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required disabled={disabled} />
        <span className="text-sm font-normal text-muted">{t("signup.errPasswordShort", { count: MIN_PASSWORD_LENGTH })}</span>
      </label>
      <label className="grid gap-2 font-semibold">
        {t("signup.confirmPassword")}
        <PasswordInput name="confirmation" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} required disabled={disabled} />
      </label>
    </>
  );
}
