import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";

import { NewPasswordFields } from "../components/profile/AccountSecurityActions";
import { BrandStripe } from "../components/ui/BrandMark";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { LanguageSelect } from "../components/ui/LanguageSelect";
import { useT } from "../i18n";
import { createRecoveryClient, supabase } from "../lib/supabaseClient";

export function RecoverPassword() {
  const t = useT();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("token_hash"));
  const [client] = useState(createRecoveryClient);
  const [userId, setUserId] = useState<string | null>(null);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [linkInvalid, setLinkInvalid] = useState(!token);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function verify() {
    if (!token || !client || submitting) return;
    setSubmitting(true);
    try {
      const { data, error: verifyError } = await client.auth.verifyOtp({ token_hash: token, type: "recovery" });
      if (verifyError || !data.user) {
        setLinkInvalid(true);
        return;
      }
      setUserId(data.user.id);
    } catch {
      setLinkInvalid(true);
    } finally {
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setSubmitting(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !userId || submitting) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("newPassword") ?? "");
    setError("");
    setSubmitting(true);
    try {
      if (!passwordChanged) {
        if (password !== fields.get("confirmation")) {
          setError(t("signup.errPasswordMismatch"));
          return;
        }
        const { error: passwordError } = await client.auth.updateUser({ password });
        if (passwordError) {
          if (passwordError.status === 401 || passwordError.code === "session_not_found") {
            setLinkInvalid(true);
          } else {
            setError(t(passwordError.code === "same_password" ? "security.samePassword" : "security.passwordError"));
          }
          return;
        }
        setPasswordChanged(true);
      }
      const { error: signOutError } = await client.auth.signOut({ scope: "global" });
      if (signOutError) {
        setError(t("security.signOutRetry"));
        return;
      }
      const mainSession = await supabase?.auth.getSession();
      if (mainSession?.data.session?.user.id === userId) {
        await supabase?.auth.signOut({ scope: "local" });
      }
      navigate("/login", { replace: true, state: { accountNotice: "password" } });
    } catch {
      setError(t("security.passwordError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-background text-text">
      <BrandStripe className="mb-8" />
      <div className="mx-auto max-w-xl px-5">
        <div className="mb-4 flex justify-end"><LanguageSelect /></div>
        <Card>
          <h1 className="mb-4 text-3xl font-bold">{t("security.reset")}</h1>
          {linkInvalid || !client ? (
            <p role="alert" className="text-danger">{t("security.recoveryExpired")}</p>
          ) : userId ? (
            <form className="grid gap-4" onSubmit={changePassword}>
              {passwordChanged ? null : <NewPasswordFields disabled={submitting} />}
              {error ? <p role="alert" className="text-danger">{error}</p> : null}
              <Button type="submit" disabled={submitting}>
                {t(submitting ? "common.saving" : passwordChanged ? "common.signOut" : "security.reset")}
              </Button>
            </form>
          ) : (
            <Button disabled={submitting} onClick={verify}>
              {t(submitting ? "common.saving" : "security.confirmRecovery")}
            </Button>
          )}
          <Link className="mt-5 inline-block font-semibold text-primary underline" to="/login">{t("security.backToLogin")}</Link>
        </Card>
      </div>
    </main>
  );
}
