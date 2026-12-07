import { ChevronRight } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Outlet } from "react-router-dom";

import { Alert } from "../components/ui/Alert";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { Field } from "../components/ui/Field";
import { Input, Select } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { NavTabs } from "../components/ui/NavTabs";
import { PageHeader } from "../components/ui/PageHeader";
import { useT } from "../i18n";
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

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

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

export function UsuariosAtivos() {
  const t = useT();
  const { profile } = useAuth();
  const isCoordinator = profile?.role === "coordinator";
  const [profiles, setProfiles] = useState<PublicProfile[] | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<PublicProfile | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function reload() {
    setProfiles(await listProfiles());
  }
  useEffect(() => {
    reload().catch(() => setError(t("users.errLoad")));
  }, []);

  const termo = semAcento(search.trim());
  const visiveis = (profiles ?? []).filter((user) => semAcento(`${user.full_name} ${user.email}`).includes(termo));

  async function saved() {
    setEditing(null);
    setMessage(t("users.accessUpdated"));
    await reload();
  }

  return (
    <div className="grid gap-3">
      <Input
        type="search"
        aria-label={t("users.search")}
        placeholder={t("users.search")}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {message ? <Alert variant="success">{message}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {profiles !== null && visiveis.length === 0 ? <EmptyState title={t("users.noneFound")} /> : null}
      {visiveis.length > 0 ? (
        <Card className="overflow-hidden !p-0">
          <ul className="divide-y divide-border">
            {visiveis.map((user) => {
              const marcas = [
                t(user.role === "coordinator" ? "role.coordinator" : "role.researcher"),
                user.is_manager && user.role === "researcher" ? t("users.management") : null,
                user.is_maintainer ? t("users.maintenance") : null,
              ].filter(Boolean).join(" · ");
              const linha = (
                <>
                  <Avatar avatarUrl={user.avatar_url} name={user.full_name} className="h-9 w-9" />
                  <span className="grid min-w-0 flex-1 gap-x-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <span className="min-w-0">
                      <span className="block truncate text-base font-semibold text-text">{user.full_name}</span>
                      <span className="block truncate text-sm text-muted">{user.email}</span>
                    </span>
                    <span className="text-sm text-text sm:text-right">
                      <span className="block">{marcas}</span>
                      {user.requires_booking_approval && user.role === "researcher" ? <span className="block text-warning-dark">{t("users.needsApproval")}</span> : null}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={user.id}>
                  {isCoordinator ? (
                    <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-background" onClick={() => { setMessage(""); setEditing(user); }}>
                      {linha}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    </button>
                  ) : (
                    <div className="flex items-center gap-3 px-4 py-3">{linha}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
      {editing ? <AcessoModal user={editing} isSelf={editing.id === profile?.id} onClose={() => setEditing(null)} onSaved={saved} /> : null}
    </div>
  );
}
