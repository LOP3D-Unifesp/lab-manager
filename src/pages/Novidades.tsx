import { NovidadesLista } from "../components/novidades/NovidadesLista";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { useT } from "../i18n";
import { NOVIDADES } from "../lib/novidades";

export function Novidades() {
  const t = useT();
  return (
    <div>
      <PageHeader title={t("whatsNew.pageTitle")} description={t("whatsNew.pageHint")} />
      <Card className="max-w-3xl">
        <NovidadesLista novidades={NOVIDADES} />
      </Card>
    </div>
  );
}
