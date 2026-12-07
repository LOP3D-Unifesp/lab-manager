import type { ReactNode } from "react";

import { t } from "../../i18n";
import { getFeedbackKindLabel, getFeedbackKindVariant, getFeedbackStatusLabel, getFeedbackStatusVariant, type MyFeedback } from "../../lib/feedback";
import { getFeedbackPhotoUrls } from "../../lib/supabaseRepository";
import { Card } from "../ui/Card";
import { PhotoGallery } from "../ui/PhotoGallery";
import { StatusBadge } from "../ui/StatusBadge";

// Cartão de uma sugestão, o mesmo para quem enviou e para quem responde. O que muda em cada tela vai em `children`.
export function FeedbackSummary({ author, children, meta, report }: { author: string; children?: ReactNode; meta: string; report: MyFeedback }) {
  return (
    <Card className="min-w-0">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={getFeedbackKindLabel(report.kind)} variant={getFeedbackKindVariant(report.kind)} />
            <StatusBadge
              label={report.status === "planned" && report.task_id ? t("feedback.approved") : getFeedbackStatusLabel(report.status)}
              variant={getFeedbackStatusVariant(report.status)}
            />
          </div>
          <p className="text-sm text-muted">{meta}</p>
        </div>

        <p className="whitespace-pre-wrap break-words text-base text-text">{report.message}</p>

        <PhotoGallery
          altFor={(n) => t("feedback.photoAlt", { n, name: author })}
          loadUrls={getFeedbackPhotoUrls}
          paths={report.photo_paths ?? []}
          zipName={`feedback-${author}-${report.created_at.slice(0, 10)}`}
        />

        {children}
      </div>
    </Card>
  );
}
