import { getLocale, useT } from "../i18n";
import { useState } from "react";

import { PessoaCartao } from "../components/pessoas/PessoaCartao";
import { PessoasBarra, combinaComBusca } from "../components/pessoas/PessoasBarra";
import { PessoaSelos } from "../components/pessoas/PessoaSelos";
import { PessoasTabela } from "../components/pessoas/PessoasTabela";
import { Card } from "../components/ui/Card";
import { FilterSelect } from "../components/ui/FilterSelect";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { ViewToggle, useViewMode } from "../components/ui/ViewToggle";
import { comparePresenca, getPresencaLabel, getPresencaVariant, usePesquisadoresCadastrados } from "../lib/pesquisadores";

type Ordenacao = "alfabetica" | "vinculo" | "presenca";
const TODOS_VINCULOS = "Todos";

export function Pesquisadores() {
  const t = useT();
  const { pesquisadores } = usePesquisadoresCadastrados();
  const [visualizacao, setVisualizacao] = useViewMode("lab-manager:researchers-view");
  const [ordenacao, setOrdenacao] = useState<Ordenacao>("alfabetica");
  const [vinculoFiltro, setVinculoFiltro] = useState(TODOS_VINCULOS);
  const [busca, setBusca] = useState("");

  const vinculosDisponiveis = [
    TODOS_VINCULOS,
    ...Array.from(new Set(pesquisadores.map((pesquisador) => pesquisador.vinculo))).sort((a, b) =>
      a.localeCompare(b, getLocale()),
    ),
  ];

  const pesquisadoresFiltrados = pesquisadores.filter(
    (pesquisador) =>
      (vinculoFiltro === TODOS_VINCULOS || pesquisador.vinculo === vinculoFiltro) &&
      combinaComBusca(busca, `${pesquisador.nome} ${pesquisador.sobrenome}`, pesquisador.email),
  );

  const pesquisadoresOrdenados = [...pesquisadoresFiltrados].sort((a, b) => {
    if (ordenacao === "vinculo") {
      return (
        a.vinculo.localeCompare(b.vinculo, getLocale()) ||
        a.nome.localeCompare(b.nome, getLocale())
      );
    }

    if (ordenacao === "presenca") {
      return (
        comparePresenca(a.presenca, b.presenca) ||
        a.nome.localeCompare(b.nome, getLocale())
      );
    }

    return `${a.nome} ${a.sobrenome}`.localeCompare(
      `${b.nome} ${b.sobrenome}`,
      getLocale(),
    );
  });

  return (
    <div>
      <PageHeader title={t("researchers.title")} description={t("researchers.subtitle")} />

      <div className="mb-4">
        <PessoasBarra search={busca} onSearch={setBusca}>
          <FilterSelect label={t("researchers.sort")} value={ordenacao} onChange={(event) => setOrdenacao(event.target.value as Ordenacao)}>
            <option value="alfabetica">{t("researchers.sortAlpha")}</option>
            <option value="vinculo">{t("researchers.sortAffiliation")}</option>
            <option value="presenca">{t("researchers.sortPresence")}</option>
          </FilterSelect>
          <FilterSelect label={t("researchers.affiliation")} value={vinculoFiltro} onChange={(event) => setVinculoFiltro(event.target.value)}>
            {vinculosDisponiveis.map((vinculo) => (
              <option key={vinculo} value={vinculo}>
                {vinculo === TODOS_VINCULOS ? t("researchers.all") : vinculo}
              </option>
            ))}
          </FilterSelect>
          <ViewToggle mode={visualizacao} onChange={setVisualizacao} />
        </PessoasBarra>
      </div>

      {pesquisadoresOrdenados.length === 0 ? (
        <Card>
          <p className="text-lg font-semibold text-muted">
            {t("researchers.none")}
          </p>
        </Card>
      ) : visualizacao === "cards" ? (
        <section className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {pesquisadoresOrdenados.map((pesquisador) => {
            const nomeCompleto = `${pesquisador.nome} ${pesquisador.sobrenome}`;
            return (
              <PessoaCartao
                key={pesquisador.id}
                acao={{ label: t("researchers.openProfile", { name: nomeCompleto }), to: `/pesquisadores/${pesquisador.id}` }}
                avatarUrl={pesquisador.avatarUrl}
                email={pesquisador.email}
                name={nomeCompleto}
                subtitle={pesquisador.vinculo}
                marks={<PessoaSelos pessoa={pesquisador.marcas} />}
              >
                <div>
                  <StatusBadge label={getPresencaLabel(pesquisador.presenca)} variant={getPresencaVariant(pesquisador.presenca)} />
                </div>
              </PessoaCartao>
            );
          })}
        </section>
      ) : (
        <PessoasTabela
          heading={t("researchers.colResearcher")}
          rows={pesquisadoresOrdenados}
          person={(pesquisador) => {
            const nomeCompleto = `${pesquisador.nome} ${pesquisador.sobrenome}`;
            return {
              id: pesquisador.id,
              name: nomeCompleto,
              avatarUrl: pesquisador.avatarUrl,
              acao: { label: t("researchers.openProfile", { name: nomeCompleto }), to: `/pesquisadores/${pesquisador.id}` },
            };
          }}
          columns={[
            { heading: t("researchers.colAffiliation"), cell: (pesquisador) => pesquisador.vinculo },
            { heading: t("users.colMarks"), cell: (pesquisador) => <PessoaSelos pessoa={pesquisador.marcas} /> },
            { heading: t("researchers.colEmail"), cell: (pesquisador) => <span className="text-sm font-semibold">{pesquisador.email}</span> },
            { heading: t("researchers.colPresence"), cell: (pesquisador) => <StatusBadge label={getPresencaLabel(pesquisador.presenca)} variant={getPresencaVariant(pesquisador.presenca)} /> },
          ]}
        />
      )}
    </div>
  );
}
