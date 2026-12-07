import { Navigate } from "react-router-dom";

import { useFeedback } from "../components/feedback/FeedbackProvider";
import { Button } from "../components/ui/Button";
import { NavTabs } from "../components/ui/NavTabs";
import { PageHeader } from "../components/ui/PageHeader";
import { useT } from "../i18n";
import { useAuth } from "../lib/auth";
import { canManage } from "../lib/domain";
import { Feedback } from "./Feedback";
import { MeusEnvios } from "./MeusEnvios";

// Quem cuida do lab vê as de todo mundo e, em outra aba, as próprias. As demais pessoas veem só as próprias.
function Pagina({ aba }: { aba: "todas" | "minhas" }) {
  const t = useT();
  const { profile } = useAuth();
  const { openFeedback } = useFeedback();
  const cuida = canManage(profile);

  return (
    <>
      <PageHeader
        title={t("feedback.title")}
        description={t(cuida && aba === "todas" ? "feedback.subtitle" : "myFeedback.subtitle")}
        action={<Button onClick={openFeedback}>{t("account.sendFeedback")}</Button>}
      />
      {cuida ? (
        <NavTabs label={t("feedback.title")} tabs={[{ to: "/feedback", label: t("feedback.tabAll") }, { to: "/meus-envios", label: t("myFeedback.title") }]} />
      ) : null}
      {cuida && aba === "todas" ? <Feedback /> : <MeusEnvios />}
    </>
  );
}

export function Sugestoes() {
  return <Pagina aba="todas" />;
}

export function MeusEnviosPagina() {
  const { profile } = useAuth();
  return canManage(profile) ? <Pagina aba="minhas" /> : <Navigate to="/feedback" replace />;
}
