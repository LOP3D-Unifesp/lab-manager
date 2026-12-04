import { Landmark, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { t } from "../../i18n";
import { useAuth } from "../../lib/auth";
import { validateContractFile, validateGrant, type FundingGrant } from "../../lib/domain";
import { getProjectErrorMessage, type ProjectDirectoryEntry } from "../../lib/projects";
import {
  createFeedback,
  deleteGrantContractFiles,
  getGrantContracts,
  listProjectDirectory,
  removeGrantContract,
  replaceMyFundingGrants,
  requestProjectJoin,
  uploadGrantContract,
} from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { ContractViewer } from "./ContractViewer";
import { FundingGrantsEditor, type JoinFeedback } from "./FundingGrantsEditor";

type ProfileGrantsCardProps = {
  profileId: string;
  /** Bolsas já salvas. */
  saved: FundingGrant[];
  /** Chamado depois de salvar, para recarregar o perfil. */
  onSaved: () => Promise<void> | void;
};

// Cartão das bolsas de fomento, com o próprio botão Salvar (não depende do "Salvar" do perfil).
export function ProfileGrantsCard({ onSaved, profileId, saved }: ProfileGrantsCardProps) {
  const { profile } = useAuth();
  const isCoordinator = profile?.role === "coordinator";
  const [joinFeedback, setJoinFeedback] = useState<JoinFeedback | null>(null);
  // Recarregar o perfil (ao trocar a foto, por exemplo) cria listas novas com o mesmo conteúdo: o rascunho só é
  // refeito quando o que está salvo muda de verdade.
  const savedKey = JSON.stringify(saved);
  const [draft, setDraft] = useState<FundingGrant[]>(saved);
  const [directory, setDirectory] = useState<ProjectDirectoryEntry[]>([]);
  const [joiningProjectId, setJoiningProjectId] = useState<string | null>(null);
  const [contracts, setContracts] = useState<Record<string, string>>({});
  const [contractBusyId, setContractBusyId] = useState<string | null>(null);
  const [viewingContract, setViewingContract] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Quando o perfil é recarregado (depois de salvar), o rascunho passa a ser o que ficou salvo e os termos são relidos
  // (salvar recria as bolsas, com ids novos).
  useEffect(() => {
    setDraft(saved);
    let active = true;
    getGrantContracts(profileId)
      .then((found) => {
        if (active) setContracts(found);
      })
      .catch(() => {
        if (active) setError(t("grants.errContractLoad"));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, profileId]);

  useEffect(() => {
    let active = true;
    listProjectDirectory()
      .then((entries) => {
        if (active) setDirectory(entries);
      })
      .catch(() => {
        if (active) setError(t("grants.errProjects"));
      });
    return () => {
      active = false;
    };
  }, []);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);

  // Todos os projetos, inclusive os encerrados: bolsas antigas também ficam registradas.
  const projects = useMemo(() => [...directory].sort((a, b) => a.name.localeCompare(b.name)), [directory]);

  function change(grants: FundingGrant[]) {
    setDraft(grants);
    setSuccess("");
    setError("");
  }

  async function requestJoin(projectId: string) {
    setJoiningProjectId(projectId);
    setJoinFeedback(null);
    try {
      await requestProjectJoin(projectId, "");
      // O coordenador entra na hora; as demais pessoas ficam com o pedido pendente.
      const patch: Partial<ProjectDirectoryEntry> = isCoordinator ? { is_member: true } : { my_request_status: "pending" };
      setDirectory((entries) => entries.map((entry) => (entry.id === projectId ? { ...entry, ...patch } : entry)));
      if (isCoordinator) setJoinFeedback({ projectId, ok: true, message: t("grants.joined") });
    } catch (reason) {
      setJoinFeedback({ projectId, ok: false, message: getProjectErrorMessage(reason) });
    } finally {
      setJoiningProjectId(null);
    }
  }

  async function uploadContract(grantId: string, file: File) {
    setError("");
    setSuccess("");
    const problem = validateContractFile(file);
    if (problem) {
      setError(t(problem === "type" ? "grants.errContractType" : "grants.errContractSize"));
      return;
    }
    setContractBusyId(grantId);
    try {
      const path = await uploadGrantContract(profileId, grantId, file);
      setContracts((current) => ({ ...current, [grantId]: path }));
      setSuccess(t("grants.contractSaved"));
    } catch {
      setError(t("grants.errContract"));
    } finally {
      setContractBusyId(null);
    }
  }

  async function removeContract(grantId: string) {
    setError("");
    setSuccess("");
    setContractBusyId(grantId);
    try {
      await removeGrantContract(grantId);
      setContracts((current) => {
        const next = { ...current };
        delete next[grantId];
        return next;
      });
    } catch {
      setError(t("grants.errContract"));
    } finally {
      setContractBusyId(null);
    }
  }

  // Projetos digitados em "Outro" que ainda não tinham sido avisados viram uma sugestão para a coordenação.
  async function suggestNewProjects() {
    const alreadySent = new Set(saved.map((grant) => grant.suggested_project_name?.trim().toLowerCase()).filter(Boolean));
    const names = new Map<string, string>();
    for (const grant of draft) {
      const name = grant.project_id ? "" : (grant.suggested_project_name?.trim() ?? "");
      if (name && !alreadySent.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
    for (const name of names.values()) {
      await createFeedback({
        kind: "suggestion",
        message: t("grants.suggestionMessage", { project: name, name: profile?.full_name ?? "" }),
        pagePath: window.location.pathname,
        userAgent: navigator.userAgent,
      });
    }
  }

  async function save() {
    setError("");
    setSuccess("");

    for (const [index, grant] of draft.entries()) {
      const issue = validateGrant(grant);
      if (issue) {
        setError(t("grants.errInvalid", { n: index + 1, problem: t(`grants.err.${issue}` as Parameters<typeof t>[0]) }));
        return;
      }
    }

    setSaving(true);
    try {
      // Bolsas removidas perdem o termo (o arquivo é apagado depois de salvar); as que ficam levam o termo junto.
      const keptIds = new Set(draft.map((grant) => grant.id));
      const orphanPaths = Object.entries(contracts)
        .filter(([grantId]) => !keptIds.has(grantId))
        .map(([, path]) => path);
      await replaceMyFundingGrants(
        profileId,
        draft.map((grant) => ({ ...grant, contract_path: grant.id ? (contracts[grant.id] ?? null) : null })),
      );
      await deleteGrantContractFiles(orphanPaths).catch(() => undefined);
      await suggestNewProjects().catch(() => undefined);
      await onSaved();
      setSuccess(t("grants.saved"));
    } catch {
      setError(t("grants.errSave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    // Este cartão fica dentro do formulário do perfil: Enter num campo não deve enviar o formulário inteiro.
    <div
      className="min-w-0"
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
      }}
    >
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
          <Landmark className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-text">{t("grants.title")}</h2>
          <p className="mt-1 text-base text-muted">{t("grants.hint")}</p>
        </div>
      </div>

      <FundingGrantsEditor
        contractBusyId={contractBusyId}
        contracts={contracts}
        dirty={dirty}
        disabled={saving}
        onOpenContract={setViewingContract}
        onRemoveContract={removeContract}
        onUploadContract={uploadContract}
        joiningProjectId={joiningProjectId}
        onChange={change}
        onRequestJoin={requestJoin}
        canJoinDirectly={isCoordinator}
        joinFeedback={joinFeedback}
        projects={projects}
        value={draft}
      />

      {error ? <p className="mt-4 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{error}</p> : null}
      {success && !dirty ? (
        <p className="mt-4 rounded-lg border border-success bg-success-soft p-3 text-base font-semibold text-success-dark">{success}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        {dirty ? <span className="text-sm font-semibold text-warning-dark">{t("grants.unsaved")}</span> : null}
        <Button disabled={saving || !dirty} onClick={save}>
          <Save className="mr-2 h-5 w-5" aria-hidden="true" />
          {saving ? t("common.saving") : t("grants.save")}
        </Button>
      </div>
    </Card>
    {viewingContract ? <ContractViewer onClose={() => setViewingContract(null)} path={viewingContract} /> : null}
    </div>
  );
}
