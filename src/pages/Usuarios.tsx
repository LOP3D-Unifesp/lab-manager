import { useEffect, useState, type FormEvent } from "react";
import { Outlet } from "react-router-dom";

import { PessoaCartao } from "../components/pessoas/PessoaCartao";
import { PessoasBarra, combinaComBusca } from "../components/pessoas/PessoasBarra";
import { PessoaSelos } from "../components/pessoas/PessoaSelos";
import { PessoasTabela } from "../components/pessoas/PessoasTabela";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { Field } from "../components/ui/Field";
import { FilterSelect } from "../components/ui/FilterSelect";
import { Select } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { NavTabs } from "../components/ui/NavTabs";
import { PageHeader } from "../components/ui/PageHeader";
import { ViewToggle, useViewMode } from "../components/ui/ViewToggle";
import { getLocale, useT } from "../i18n";
import { useAuth } from "../lib/auth";
import type { ProfileRole, PublicProfile } from "../lib/domain";
import { listProfiles, updateProfileAccess, type ProfileAccess } from "../lib/supabaseRepository";

export function UsuariosLayout() {
  const t = useT();
  return (
    <div>
      <PageHeader title={t("users.title")} description={t("users.subtitle")} />
      <NavTabs label={t("users.sections")} tabs={[{ to: "/usuarios", label: t("users.tabActive") }, { to: "/usuarios/convites", label: t("users.tabInvites") }]} />
      <Outlet />
    </div>
  );
}

function Opcao({ checked, hint, label, onChange }: { checked: boolean; hint: string; label: string; onChange: (value: boolean) => void }) {
  return (
    <label className="flex cursor-pointer gap-3 border-t border-border py-3">
      <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-primary" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <span className="block text-base font-semibold text-text">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
    </label>
  );
}

function AcessoModal({ isSelf, onClose, onSaved, user }: { isSelf: boolean; onClose: () => void; onSaved: () => Promise<void>; user: PublicProfile }) {
  const t = useT();
  const [role, setRole] = useState<ProfileRole>(user.role);
  const [manager, setManager] = useState(user.is_manager);
  const [maintainer, setMaintainer] = useState(user.is_maintainer);
  const [approval, setApproval] = useState(user.requires_booking_approval);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Só vai o que mudou.
  const patch: ProfileAccess = {
    ...(role !== user.role ? { role } : {}),
    ...(manager !== user.is_manager ? { is_manager: manager } : {}),
    ...(maintainer !== user.is_maintainer ? { is_maintainer: maintainer } : {}),
    ...(approval !== user.requires_booking_approval ? { requires_booking_approval: approval } : {}),
  };
  const changed = Object.keys(patch).length > 0;

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!changed || saving) return;
    try {
      setSaving(true);
      setError("");
      await updateProfileAccess(user.id, patch);
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("users.errSave"));
      setSaving(false);
    }
  }

  return (
    <Modal narrow title={user.full_name} description={user.email} onClose={onClose} onSave={() => void save()} unsaved={changed} trackInputs={false}>
      <form className="grid" onSubmit={save}>
        <Field className="mb-4" label={t("users.role")}>
          <Select disabled={isSelf} value={role} onChange={(event) => setRole(event.target.value as ProfileRole)}>
            <option value="researcher">{t("role.researcher")}</option>
            <option value="coordinator">{t("role.coordinator")}</option>
          </Select>
        </Field>
        {role === "researcher" ? <Opcao label={t("users.management")} hint={t("users.managementHint")} checked={manager} onChange={setManager} /> : null}
        <Opcao label={t("users.maintenance")} hint={t("users.maintenanceHint")} checked={maintainer} onChange={setMaintainer} />
        {role === "researcher" ? <Opcao label={t("users.printApproval")} hint={t("users.printApprovalHint")} checked={approval} onChange={setApproval} /> : null}
        {error ? <Alert className="mb-3">{error}</Alert> : null}
        <div className="flex justify-end gap-3 border-t border-border pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" disabled={!changed || saving}>{saving ? t("common.saving") : t("common.save")}</Button>
        </div>
      </form>
    </Modal>
  );
}

type Ordenacao = "alfabetica" | "papel";
type Filtro = "todos" | "coordenacao" | "pesquisadores" | "gestao" | "manutencao" | "aprovacao";

const filtros: Record<Filtro, (user: PublicProfile) => boolean> = {
  todos: () => true,
  coordenacao: (user) => user.role === "coordinator",
  pesquisadores: (user) => user.role === "researcher",
  gestao: (user) => user.role === "researcher" && user.is_manager,
  manutencao: (user) => user.is_maintainer,
  aprovacao: (user) => user.role === "researcher" && user.requires_booking_approval,
};

const peso = (user: PublicProfile) => (user.role === "coordinator" ? 0 : user.is_manager ? 1 : 2);

export function UsuariosAtivos() {
  const t = useT();
  const { profile } = useAuth();
  const isCoordinator = profile?.role === "coordinator";
  const [profiles, setProfiles] = useState<PublicProfile[] | null>(null);
  const [search, setSearch] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [ordenacao, setOrdenacao] = useState<Ordenacao>("alfabetica");
  const [visualizacao, setVisualizacao] = useViewMode("lab-manager:users-view");
  const [editing, setEditing] = useState<PublicProfile | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function reload() {
    setProfiles(await listProfiles());
  }
  useEffect(() => {
    reload().catch(() => setError(t("users.errLoad")));
  }, []);

  const visiveis = (profiles ?? []).filter((user) => filtros[filtro](user) && combinaComBusca(search, user.full_name, user.email))
    // Por papel: coordenação primeiro, depois a gestão e os demais, cada grupo em ordem alfabética.
    .sort((a, b) => (ordenacao === "papel" ? peso(a) - peso(b) : 0) || a.full_name.localeCompare(b.full_name, getLocale()));

  async function saved() {
    setEditing(null);
    setMessage(t("users.accessUpdated"));
    await reload();
  }

  const papel = (user: PublicProfile) => t(user.role === "coordinator" ? "role.coordinator" : "role.researcher");
  const comAprovacao = (user: PublicProfile) => user.role === "researcher" && user.requires_booking_approval;
  // Só a coordenação edita o acesso.
  const acao = (user: PublicProfile) =>
    isCoordinator
      ? { label: t("users.editAccess", { name: user.full_name }), onClick: () => { setMessage(""); setEditing(user); } }
      : undefined;

  return (
    <div className="grid gap-4">
      <PessoasBarra search={search} onSearch={setSearch}>
        <FilterSelect label={t("researchers.sort")} value={ordenacao} onChange={(event) => setOrdenacao(event.target.value as Ordenacao)}>
          <option value="alfabetica">{t("researchers.sortAlpha")}</option>
          <option value="papel">{t("users.role")}</option>
        </FilterSelect>
        <FilterSelect label={t("users.show")} value={filtro} onChange={(event) => setFiltro(event.target.value as Filtro)}>
          <option value="todos">{t("researchers.all")}</option>
          <option value="coordenacao">{t("role.coordinator")}</option>
          <option value="pesquisadores">{t("role.researcher")}</option>
          <option value="gestao">{t("users.management")}</option>
          <option value="manutencao">{t("users.maintenance")}</option>
          <option value="aprovacao">{t("users.needsApproval")}</option>
        </FilterSelect>
        <ViewToggle mode={visualizacao} onChange={setVisualizacao} />
      </PessoasBarra>
      {message ? <Alert variant="success">{message}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {profiles !== null && visiveis.length === 0 ? <EmptyState title={t("users.noneFound")} /> : null}
      {visiveis.length === 0 ? null : visualizacao === "cards" ? (
        <section className="grid auto-rows-fr gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visiveis.map((user) => (
            <PessoaCartao key={user.id} acao={acao(user)} avatarUrl={user.avatar_url} email={user.email} name={user.full_name} subtitle={papel(user)} marks={<PessoaSelos pessoa={user} />}>
              <p className={`text-sm font-semibold ${comAprovacao(user) ? "text-warning-dark" : "text-muted"}`}>
                {t(comAprovacao(user) ? "users.needsApproval" : "users.autoApproval")}
              </p>
            </PessoaCartao>
          ))}
        </section>
      ) : (
        <PessoasTabela
          heading={t("users.colPerson")}
          rows={visiveis}
          person={(user) => ({ id: user.id, name: user.full_name, avatarUrl: user.avatar_url, acao: acao(user) })}
          columns={[
            { heading: t("users.role"), cell: papel },
            { heading: t("users.colMarks"), cell: (user) => <PessoaSelos pessoa={user} /> },
            { heading: t("researchers.colEmail"), cell: (user) => <span className="text-sm font-semibold">{user.email}</span> },
            { heading: t("users.colPrints"), cell: (user) => (comAprovacao(user) ? <span className="font-semibold text-warning-dark">{t("users.needsApproval")}</span> : "—") },
          ]}
        />
      )}
      {editing ? <AcessoModal user={editing} isSelf={editing.id === profile?.id} onClose={() => setEditing(null)} onSaved={saved} /> : null}
    </div>
  );
}
