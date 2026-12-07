import { MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";

import { FEEDBACK_CHANGED_EVENT, useFeedback } from "../components/feedback/FeedbackProvider";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { getLocale, useT } from "../i18n";
import { useAuth } from "../lib/auth";
import {
  getFeedbackErrorMessage,
  getFeedbackKindLabel,
  getFeedbackKindVariant,
  getFeedbackStatusLabel,
  getFeedbackStatusVariant,
  type MyFeedback,
} from "../lib/feedback";
import { listMyFeedback } from "../lib/supabaseRepository";

export function MeusEnvios() {
  const t = useT();
  const { profile } = useAuth();
  const { openFeedback } = useFeedback();
  const [reports, setReports] = useState<MyFeedback[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!profile?.id) return undefined;
    let ativo = true;
    const carregar = () => {
      listMyFeedback(profile.id)
        .then((data) => ativo && setReports(data))
        .catch((error) => ativo && setErro(getFeedbackErrorMessage(error)));
    };
    carregar();
    window.addEventListener(FEEDBACK_CHANGED_EVENT, carregar);
    return () => {
      ativo = false;
      window.removeEventListener(FEEDBACK_CHANGED_EVENT, carregar);
    };
  }, [profile?.id]);

  const data = (value: string) => new Intl.DateTimeFormat(getLocale(), { dateStyle: "short" }).format(new Date(value));

  return (
    <div>
      <PageHeader
        title={t("myFeedback.title")}
        description={t("myFeedback.subtitle")}
        action={<Button onClick={openFeedback}>{t("account.sendFeedback")}</Button>}
      />
      {erro ? <p role="alert" className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p> : null}
      {reports === null && !erro ? <p className="text-lg text-muted">{t("feedback.loading")}</p> : null}
      {reports?.length === 0 ? (
        <Card>
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <MessageSquare className="h-8 w-8 text-muted" aria-hidden="true" />
            <p className="text-lg font-semibold">{t("myFeedback.none")}</p>
          </div>
        </Card>
      ) : null}
      <div className="grid max-w-3xl gap-4">
        {reports?.map((report) => (
          <Card key={report.id}>
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge label={getFeedbackKindLabel(report.kind)} variant={getFeedbackKindVariant(report.kind)} />
                  <StatusBadge
                    label={report.status === "planned" && report.task_id ? t("feedback.approved") : getFeedbackStatusLabel(report.status)}
                    variant={getFeedbackStatusVariant(report.status)}
                  />
                </div>
                <p className="text-sm text-muted">{data(report.created_at)}</p>
              </div>
              <p className="whitespace-pre-wrap break-words text-base text-text">{report.message}</p>
              {report.coordinator_note ? (
                <div className="rounded-lg border border-border bg-background p-3">
                  <p className="text-sm font-semibold text-muted">{t("myFeedback.reply")}</p>
                  <p className="whitespace-pre-wrap break-words text-base text-text">{report.coordinator_note}</p>
                </div>
              ) : null}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
