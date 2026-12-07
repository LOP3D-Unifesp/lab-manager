import { useEffect, useState } from "react";

import { FEEDBACK_CHANGED_EVENT } from "../components/feedback/FeedbackProvider";
import { FeedbackSummary } from "../components/feedback/FeedbackSummary";
import { Alert } from "../components/ui/Alert";
import { EmptyState } from "../components/ui/EmptyState";
import { getLocale, useT } from "../i18n";
import { useAuth } from "../lib/auth";
import { getFeedbackErrorMessage, type MyFeedback } from "../lib/feedback";
import { listMyFeedback } from "../lib/supabaseRepository";

export function MeusEnvios() {
  const t = useT();
  const { profile } = useAuth();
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
      {erro ? <Alert className="mb-4">{erro}</Alert> : null}
      {reports === null && !erro ? <p className="text-lg text-muted">{t("feedback.loading")}</p> : null}
      {reports?.length === 0 ? <EmptyState title={t("myFeedback.none")} /> : null}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        {reports?.map((report) => (
          <FeedbackSummary key={report.id} author={profile?.full_name ?? ""} meta={data(report.created_at)} report={report}>
            {report.coordinator_note ? (
              <div className="rounded-lg border border-border bg-background p-3">
                <p className="text-sm font-semibold text-muted">{t("myFeedback.reply")}</p>
                <p className="whitespace-pre-wrap break-words text-base text-text">{report.coordinator_note}</p>
              </div>
            ) : null}
          </FeedbackSummary>
        ))}
      </div>
    </div>
  );
}
