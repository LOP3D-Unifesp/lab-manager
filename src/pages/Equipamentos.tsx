import { FormEvent, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { History, ImagePlus, MessageSquareWarning, Pencil, Plus, Wrench, CalendarRange } from "lucide-react";

import { EndMaintenanceModal } from "../components/equipamentos/EndMaintenanceModal";
import { MaintenanceHistoryModal } from "../components/equipamentos/MaintenanceHistoryModal";
import { DedicationModal } from "../components/equipamentos/DedicationModal";
import { currentDedication, formatDay, type EquipmentDedication } from "../lib/dedications";
import { MaintenanceRequestsPanel } from "../components/equipamentos/MaintenanceRequestsPanel";
import { ReportProblemModal } from "../components/equipamentos/ReportProblemModal";
import { StartMaintenanceModal } from "../components/equipamentos/StartMaintenanceModal";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { ViewToggle, useViewMode } from "../components/ui/ViewToggle";
import { usePasteImages } from "../lib/clipboardImages";
import { isAcceptedPhoto, resizePhoto } from "../lib/imageResize";
import { ImageEditor } from "../components/ui/ImageEditor";
import {
  formatMaintenanceDate,
  formatMaintenanceDateTime,
  formatMaintenanceDuration,
  getOpenEpisode,
  type MaintenanceEpisode,
} from "../lib/maintenance";
import { useAuth } from "../lib/auth";
import { countOpenRequests, isRequestActive, sortRequests, type MaintenanceRequest } from "../lib/maintenanceRequests";
import {
  canManage,
  canMaintain,
  equipmentUsesMaterial,
  getTimezonePadrao,
  getEquipmentStatusLabel,
  type Equipment,
  type EquipmentMaterial,
  type EquipmentStatus,
  type EquipmentType,
  type Material,
} from "../lib/domain";
import {
  createEquipment,
  createEquipmentType,
  listEquipment,
  listEquipmentMaterials,
  listEquipmentTypes,
  listMaintenanceEpisodes,
  listMaintenanceRequests,
  listMaterials,
  setEquipmentMaterials,
  listDedications,
  setEquipmentPhoto,
  updateEquipment,
} from "../lib/supabaseRepository";
import { inputClassName } from "../components/ui/formStyles";
import { getLocale, localizedName, t as translate, useT } from "../i18n";

type EquipmentForm = {
  name: string;
  type_id: string;
  model: string;
  asset_tag: string;
  location: string;
  notes: string;
  status: EquipmentStatus;
  materialIds: string[];
};

const statusOptions: EquipmentStatus[] = ["active", "unavailable", "disabled"];

function toNullable(value: string) {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function materialIdsForEquipment(equipmentId: string, items: EquipmentMaterial[]) {
  return items.filter((item) => item.equipment_id === equipmentId).map((item) => item.material_id);
}

function getErrorMessage(error: unknown) {
  const text = error instanceof Error ? error.message : "";
  if (text.includes("equipment_name_key")) return translate("equipment.errDuplicateName");
  if (text.includes("equipment_types_name_key")) return translate("equipment.errDuplicateType");
  return text || translate("equipment.errSave");
}

export function Equipamentos() {
  const t = useT();
  const { labSettings, profile } = useAuth();
  const timezone = labSettings?.timezone || getTimezonePadrao();
  const gerencia = canManage(profile);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: labSettings?.timezone || undefined }).format(new Date());
  const podeManter = canMaintain(profile);
  const [searchParams, setSearchParams] = useSearchParams();
  const vista = searchParams.get("vista") === "chamados" ? "chamados" : "equipamentos";
  // "Abrir chamado" (botão da aba e atalho da Inicial): o formulário abre sem equipamento escolhido.
  const novoChamado = vista === "chamados" && searchParams.get("novo") === "1";
  const [requests, setRequests] = useState<MaintenanceRequest[]>([]);
  const [reportarEm, setReportarEm] = useState<Equipment | null>(null);
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [types, setTypes] = useState<EquipmentType[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [equipmentMaterials, setEquipmentMaterialsState] = useState<EquipmentMaterial[]>([]);
  const [filtroTipo, setFiltroTipo] = useState("all");
  const [episodes, setEpisodes] = useState<MaintenanceEpisode[]>([]);
  const [iniciarEm, setIniciarEm] = useState<Equipment | null>(null);
  const [liberarEm, setLiberarEm] = useState<Equipment | null>(null);
  const [historicoDe, setHistoricoDe] = useState<Equipment | null>(null);
  const [dedications, setDedications] = useState<EquipmentDedication[]>([]);
  const [dedicarEm, setDedicarEm] = useState<Equipment | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Equipment | null>(null);
  const [form, setForm] = useState<EquipmentForm | null>(null);
  const [novoTipo, setNovoTipo] = useState<{ name: string; name_en: string; name_es: string; uses_material: boolean } | null>(null);
  const [erro, setErro] = useState("");
  const [avisoManutencao, setAvisoManutencao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [modo, mudarModo] = useViewMode("lab-manager:equipment-view");
  // Foto escolhida no formulário (ainda não enviada) e se a atual deve ser removida ao salvar.
  const [novaFoto, setNovaFoto] = useState<{ file: File; preview: string } | null>(null);
  const [removerFoto, setRemoverFoto] = useState(false);
  const [fotoParaAjustar, setFotoParaAjustar] = useState<File | null>(null);

  async function carregarDados() {
    const [equipmentData, typesData, materialsData, equipmentMaterialsData, episodesData, requestsData] = await Promise.all([
      listEquipment(),
      listEquipmentTypes(),
      listMaterials(),
      listEquipmentMaterials(),
      listMaintenanceEpisodes(),
      listMaintenanceRequests(),
    ]);
    setEquipmentList(equipmentData);
    setTypes(typesData);
    setMaterials(materialsData);
    setEquipmentMaterialsState(equipmentMaterialsData);
    setEpisodes(episodesData);
    setDedications(await listDedications());
    setRequests(requestsData);
    window.dispatchEvent(new Event("maintenance-requests-changed"));
  }

  async function recarregar() {
    try {
      await carregarDados();
    } catch (error) {
      setErro(getErrorMessage(error));
    }
  }

  useEffect(() => {
    let ativo = true;
    carregarDados().catch((error) => {
      if (ativo) setErro(error instanceof Error ? error.message : t("equipment.loadError"));
    });
    return () => {
      ativo = false;
    };
  }, []);

  const materiaisPorEquipamento = useMemo(() => {
    return equipmentList.reduce<Record<string, Material[]>>((mapa, item) => {
      const ids = new Set(materialIdsForEquipment(item.id, equipmentMaterials));
      mapa[item.id] = materials.filter((material) => ids.has(material.id));
      return mapa;
    }, {});
  }, [materials, equipmentMaterials, equipmentList]);

  const contagemPorTipo = useMemo(
    () =>
      equipmentList.reduce<Record<string, number>>((mapa, item) => {
        mapa[item.type_id] = (mapa[item.type_id] ?? 0) + 1;
        return mapa;
      }, {}),
    [equipmentList],
  );

  const chamadosAtivos = requests.filter((request) => isRequestActive(request.status)).length;
  const visiveis = equipmentList.filter((item) => filtroTipo === "all" || item.type_id === filtroTipo);
  const tipoDoForm = types.find((type) => type.id === form?.type_id);

  function formVazio(): EquipmentForm {
    const padrao = types.find((type) => type.uses_material) ?? types[0];
    return {
      name: "",
      type_id: padrao?.id ?? "",
      model: "",
      asset_tag: "",
      location: "",
      notes: "",
      status: "active",
      materialIds: [],
    };
  }

  function abrirCadastro() {
    if (!gerencia) return;
    setErro("");
    setEmEdicao(null);
    setForm(formVazio());
    setNovoTipo(null);
    setModalAberto(true);
  }

  function abrirEdicao(item: Equipment) {
    setErro("");
    setEmEdicao(item);
    setForm({
      name: item.name,
      type_id: item.type_id,
      model: item.model ?? "",
      asset_tag: item.asset_tag ?? "",
      location: item.location ?? "",
      notes: item.notes ?? "",
      status: item.status,
      materialIds: materialIdsForEquipment(item.id, equipmentMaterials),
    });
    setNovoTipo(null);
    setModalAberto(true);
  }

  function escolherFoto(files: File[] | FileList | null) {
    const file = Array.from(files ?? []).find(isAcceptedPhoto);
    if (file) setFotoParaAjustar(file);
  }

  function usarFoto(file: File) {
    setFotoParaAjustar(null);
    if (!file) return;
    if (novaFoto) URL.revokeObjectURL(novaFoto.preview);
    setNovaFoto({ file, preview: URL.createObjectURL(file) });
    setRemoverFoto(false);
  }

  usePasteImages(escolherFoto, modalAberto && form !== null && fotoParaAjustar === null);

  function fecharModal() {
    if (novaFoto) URL.revokeObjectURL(novaFoto.preview);
    setNovaFoto(null);
    setRemoverFoto(false);
    setModalAberto(false);
    setEmEdicao(null);
    setForm(null);
    setNovoTipo(null);
    setErro("");
  }

  function atualizarForm(patch: Partial<EquipmentForm>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
  }

  function alternarMaterial(materialId: string) {
    setForm((current) =>
      current
        ? {
            ...current,
            materialIds: current.materialIds.includes(materialId)
              ? current.materialIds.filter((id) => id !== materialId)
              : [...current.materialIds, materialId],
          }
        : current,
    );
  }

  function fecharChamado() {
    setReportarEm(null);
    if (novoChamado) setSearchParams({ vista: "chamados" }, { replace: true });
  }

  async function cadastrarTipo() {
    const name = novoTipo?.name.trim();
    if (!novoTipo || !name) {
      setErro(t("equipment.errTypeName"));
      return;
    }
    try {
      setSalvando(true);
      const type = await createEquipmentType({ name, name_en: novoTipo.name_en.trim() || null, name_es: novoTipo.name_es.trim() || null, uses_material: novoTipo.uses_material });
      setTypes((current) => [...current, type].sort((a, b) => a.name.localeCompare(b.name, getLocale())));
      atualizarForm({ type_id: type.id });
      setNovoTipo(null);
      setErro("");
    } catch (error) {
      setErro(getErrorMessage(error));
    } finally {
      setSalvando(false);
    }
  }

  async function salvarEquipamento(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!gerencia || !form) {
      setErro(t("equipment.errCoordinatorOnly"));
      return;
    }
    const name = form.name.trim();
    if (!name) {
      setErro(t("equipment.errName"));
      return;
    }
    if (!form.type_id) {
      setErro(t("equipment.errType"));
      return;
    }

    const input = {
      name,
      type_id: form.type_id,
      model: toNullable(form.model),
      asset_tag: toNullable(form.asset_tag),
      location: toNullable(form.location),
      notes: toNullable(form.notes),
      status: form.status,
    };

    try {
      setSalvando(true);
      const salvo = emEdicao ? await updateEquipment(emEdicao.id, input) : await createEquipment(input);
      // Compatibilidade de material só existe para tipos que usam material.
      await setEquipmentMaterials(salvo.id, tipoDoForm?.uses_material ? form.materialIds : []);
      if (novaFoto || (removerFoto && emEdicao?.photo_url)) {
        try {
          await setEquipmentPhoto(salvo.id, novaFoto ? await resizePhoto(novaFoto.file) : null, emEdicao?.photo_url ?? null);
        } catch {
          // O equipamento já foi salvo; só a foto falhou.
          await carregarDados();
          setErro(t("equipment.photoError"));
          return;
        }
      }
      await carregarDados();
      fecharModal();
    } catch (error) {
      setErro(getErrorMessage(error));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div>
      <PageHeader
        title={t("equipment.title")}
        description={t("equipment.subtitle")}
        action={
          vista === "chamados" ? (
            <Button fullWidth variant="primary" onClick={() => setSearchParams({ vista: "chamados", novo: "1" }, { replace: true })}>
              <Plus className="mr-2 h-5 w-5" aria-hidden="true" />
              {t("equipment.openRequest")}
            </Button>
          ) : gerencia ? (
            <Button fullWidth variant="primary" onClick={abrirCadastro}>
              <Plus className="mr-2 h-5 w-5" aria-hidden="true" />
              {t("equipment.register")}
            </Button>
          ) : undefined
        }
      />

      {avisoManutencao ? (
        <p role="status" className="mb-4 rounded-lg border border-success bg-success-soft p-3 font-semibold text-success-dark">{avisoManutencao}</p>
      ) : null}

      <div role="tablist" aria-label={t("equipment.section")} className="mb-4 flex gap-2 border-b border-border">
        {([["equipamentos", t("equipment.tabEquipment")], ["chamados", t("equipment.tabRequests")]] as const).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={vista === id}
            className={[
              "-mb-px border-b-2 px-4 py-2 text-base font-semibold transition",
              vista === id ? "border-primary text-primary-dark" : "border-transparent text-muted hover:text-primary",
            ].join(" ")}
            onClick={() => setSearchParams(id === "chamados" ? { vista: "chamados" } : {}, { replace: true })}
          >
            {label}
            {id === "chamados" && chamadosAtivos > 0 ? (
              <span className="ml-2 rounded-full bg-warning-soft px-2 py-0.5 text-sm text-text">{chamadosAtivos}</span>
            ) : null}
          </button>
        ))}
      </div>

      {vista === "chamados" ? (
        <MaintenanceRequestsPanel
          requests={requests}
          equipment={equipmentList}
          types={types}
          profileId={profile?.id ?? null}
          canMaintainNow={podeManter}
          timezone={timezone}
          onChanged={recarregar}
        />
      ) : equipmentList.length > 0 ? (
        <>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div role="tablist" aria-label={t("equipment.typeFilter")} className="flex flex-wrap gap-2">
            {[{ id: "all", name: t("equipment.all"), total: equipmentList.length }, ...types.filter((type) => contagemPorTipo[type.id]).map((type) => ({ id: type.id, name: localizedName(type), total: contagemPorTipo[type.id] }))].map(
              (item) => (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={filtroTipo === item.id}
                  className={[
                    "rounded-full border px-4 py-2 text-base font-semibold transition",
                    filtroTipo === item.id
                      ? "border-primary bg-primary-soft text-primary-dark"
                      : "border-border bg-surface text-muted hover:border-primary",
                  ].join(" ")}
                  onClick={() => setFiltroTipo(item.id)}
                >
                  {item.name} <span className="font-normal">({item.total})</span>
                </button>
              ),
            )}
          </div>
          <ViewToggle mode={modo} onChange={mudarModo} />
          </div>

          {modo === "lista" ? (
            <section className="grid gap-2">
              {visiveis.map((item) => {
                const emManutencao = item.status === "maintenance" || item.status === "stopped";
                return (
                  <div key={item.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3 sm:p-4 lg:flex-row lg:items-center lg:gap-6">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {item.photo_url ? (
                        <img src={item.photo_url} alt={t("equipment.photoAlt", { name: item.name })} loading="lazy" className="h-12 w-16 shrink-0 rounded-lg border border-border object-cover" />
                      ) : (
                        <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-border text-muted">
                          <ImagePlus className="h-5 w-5" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <h3 className="break-words text-lg font-bold leading-snug text-text">{item.name}</h3>
                        <p className="break-words text-sm text-muted">
                          {[item.type ? localizedName(item.type) : null, item.model, item.location].filter(Boolean).join(" · ") || t("equipment.modelNotInformed")}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:w-56 lg:shrink-0">
                      <StatusBadge
                        label={getEquipmentStatusLabel(item.status)}
                        variant={item.status === "active" ? "success" : item.status === "stopped" ? "danger" : "warning"}
                      />
                      {countOpenRequests(requests, item.id) > 0 ? (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full bg-warning-soft px-3 text-sm font-semibold text-text transition hover:underline"
                          onClick={() => setSearchParams({ vista: "chamados" }, { replace: true })}
                        >
                          {t("equipment.openRequests", { count: countOpenRequests(requests, item.id) })}
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                      {currentDedication(dedications, item.id, hoje) ? (
                        <span className="text-sm font-semibold text-text">
                          {t("dedication.badge", { project: currentDedication(dedications, item.id, hoje)!.project_name, from: formatDay(currentDedication(dedications, item.id, hoje)!.starts_on), to: formatDay(currentDedication(dedications, item.id, hoje)!.ends_on) })}
                        </span>
                      ) : null}
                      {gerencia && item.type?.uses_material ? (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md text-sm font-semibold text-muted transition hover:text-primary"
                          onClick={() => setDedicarEm(item)}
                        >
                          <CalendarRange className="h-4 w-4" aria-hidden="true" />
                          {t("dedication.action")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md px-2 text-sm font-semibold text-muted transition hover:text-primary"
                        onClick={() => setReportarEm(item)}
                      >
                        <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                        {t("equipment.reportProblem")}
                      </button>
                      {podeManter ? (
                        emManutencao ? (
                          <Button className="min-h-9 px-3 py-2 text-sm" variant="success" onClick={() => setLiberarEm(item)}>
                            {t("equipment.release")}
                          </Button>
                        ) : (
                          <Button className="min-h-9 px-3 py-2 text-sm" variant="secondary" onClick={() => setIniciarEm(item)}>
                            <Wrench className="mr-2 h-4 w-4" aria-hidden="true" />
                            {t("equipment.startMaintenance")}
                          </Button>
                        )
                      ) : null}
                      {gerencia ? (
                        <button
                          type="button"
                          title={t("equipment.edit")}
                          aria-label={t("equipment.editNamed", { name: item.name })}
                          onClick={() => abrirEdicao(item)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted transition hover:bg-primary-soft hover:text-primary"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </section>
          ) : (
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visiveis.map((item) => {
              const compatibilities = materiaisPorEquipamento[item.id] ?? [];
              return (
                <Card key={item.id} className="flex min-h-full flex-col">
                  {item.photo_url ? (
                    <img src={item.photo_url} alt={t("equipment.photoAlt", { name: item.name })} loading="lazy" className="mb-4 aspect-[4/3] w-full rounded-lg border border-border bg-white object-contain" />
                  ) : null}
                  <div className="flex items-start justify-between gap-4">
                    <h3 className="min-w-0 flex-1 break-words text-2xl font-bold text-text">{item.name}</h3>
                    <span className="shrink-0 whitespace-nowrap">
                      <StatusBadge
                        label={getEquipmentStatusLabel(item.status)}
                        variant={item.status === "active" ? "success" : item.status === "stopped" ? "danger" : "warning"}
                      />
                    </span>
                  </div>
                  {/* Tipo e modelo numa linha própria, com a largura toda do card (o selo não a divide). */}
                  <p className="mt-2 break-words text-lg text-muted">
                    {[item.type ? localizedName(item.type) : null, item.model].filter(Boolean).join(" · ") || t("equipment.modelNotInformed")}
                  </p>
                  {(() => {
                    const ativos = sortRequests(requests.filter((request) => request.equipment_id === item.id && isRequestActive(request.status)));
                    const aberto = item.status === "maintenance" ? getOpenEpisode(episodes, item.id) : null;
                    // Se o motivo da manutenção é o próprio chamado (texto automático), a lista abaixo já o mostra.
                    const motivoJaListado = aberto !== null && aberto.reason.startsWith("Chamado") && ativos.length > 0;
                    // As duas situações usam a mesma caixa: título numa linha e um detalhe curto.
                    const caixa =
                      item.status === "stopped"
                        ? {
                            classes: "border-danger bg-danger-soft",
                            titulo: t("equipment.stopped"),
                            detalhe: t("equipment.stoppedHint"),
                          }
                        : item.status === "maintenance"
                          ? {
                              classes: "border-warning-dark bg-warning-soft",
                              titulo: aberto ? t("equipment.inMaintenanceSince", { date: formatMaintenanceDateTime(aberto.started_at, timezone) }) : t("equipment.inMaintenance"),
                              detalhe: [
                                aberto ? t("equipment.ago", { duration: formatMaintenanceDuration(aberto.started_at, null, new Date()) }) : null,
                                aberto && !motivoJaListado ? aberto.reason : null,
                                aberto?.expected_return_on ? t("equipment.expectedReturn", { date: formatMaintenanceDate(aberto.expected_return_on) }) : null,
                              ]
                                .filter(Boolean)
                                .join(" · "),
                            }
                          : null;
                    return (
                      <>
                        {caixa ? (
                          <div className={`mt-3 grid gap-0.5 rounded-lg border p-3 text-sm text-text ${caixa.classes}`}>
                            <p className="flex items-center gap-2 font-semibold">
                              <Wrench className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {caixa.titulo}
                            </p>
                            {caixa.detalhe ? <p className="break-words">{caixa.detalhe}</p> : null}
                          </div>
                        ) : null}
                        {ativos.length > 0 ? (
                          <ul className="mt-3 grid gap-1.5 text-sm text-muted">
                            {ativos.slice(0, 2).map((request) => (
                              <li key={request.id} className="break-words">
                                <span className="font-semibold text-text">{request.requested_by_name ?? t("equipment.someone")}</span>{" "}
                                {request.urgency === "urgent" ? t("equipment.openedUrgent") : t("equipment.openedRequest")}{" "}
                                {t("equipment.openedOn", { date: formatMaintenanceDateTime(request.created_at, timezone) })}{" "}
                                “{request.description.length > 90 ? `${request.description.slice(0, 87)}...` : request.description}”
                              </li>
                            ))}
                            {ativos.length > 2 ? <li>{t("equipment.moreRequests", { count: ativos.length - 2 })}</li> : null}
                          </ul>
                        ) : null}
                      </>
                    );
                  })()}
                  <dl className="mt-4 grid gap-2 text-base leading-6 text-muted">
                    <div>
                      <dt className="font-semibold text-text">{t("equipment.location")}</dt>
                      <dd>{item.location ?? t("common.notInformed")}</dd>
                    </div>
                    {item.asset_tag ? (
                      <div>
                        <dt className="font-semibold text-text">{t("equipment.assetTag")}</dt>
                        <dd>{item.asset_tag}</dd>
                      </div>
                    ) : null}
                    {equipmentUsesMaterial(item) ? (
                      <div>
                        <dt className="font-semibold text-text">{t("equipment.compatibleMaterials")}</dt>
                        <dd>
                          {compatibilities.length > 0
                            ? compatibilities.map((material) => material.name).join(", ")
                            : t("equipment.noCompatibleMaterial")}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                  <div className="mt-auto grid gap-3 pt-5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {episodes.some((episode) => episode.equipment_id === item.id) ? (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md text-sm font-semibold text-muted transition hover:text-primary"
                          onClick={() => setHistoricoDe(item)}
                        >
                          <History className="h-4 w-4" aria-hidden="true" />
                          {t("equipment.history")}
                        </button>
                      ) : null}
                      {currentDedication(dedications, item.id, hoje) ? (
                        <span className="text-sm font-semibold text-text">
                          {t("dedication.badge", { project: currentDedication(dedications, item.id, hoje)!.project_name, from: formatDay(currentDedication(dedications, item.id, hoje)!.starts_on), to: formatDay(currentDedication(dedications, item.id, hoje)!.ends_on) })}
                        </span>
                      ) : null}
                      {gerencia && item.type?.uses_material ? (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md text-sm font-semibold text-muted transition hover:text-primary"
                          onClick={() => setDedicarEm(item)}
                        >
                          <CalendarRange className="h-4 w-4" aria-hidden="true" />
                          {t("dedication.action")}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-md text-sm font-semibold text-muted transition hover:text-primary"
                        onClick={() => setReportarEm(item)}
                      >
                        <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
                        {t("equipment.reportProblem")}
                      </button>
                      {countOpenRequests(requests, item.id) > 0 ? (
                        <button
                          type="button"
                          className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full bg-warning-soft px-3 text-sm font-semibold text-text transition hover:underline"
                          onClick={() => setSearchParams({ vista: "chamados" }, { replace: true })}
                        >
                          {t("equipment.openRequests", { count: countOpenRequests(requests, item.id) })}
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {podeManter ? (
                        item.status === "maintenance" || item.status === "stopped" ? (
                          <Button className="min-h-9 whitespace-nowrap px-3 py-2 text-sm" variant="success" onClick={() => setLiberarEm(item)}>
                            {t("equipment.release")}
                          </Button>
                        ) : (
                          <Button className="min-h-9 whitespace-nowrap px-3 py-2 text-sm" variant="secondary" onClick={() => setIniciarEm(item)}>
                            <Wrench className="mr-2 h-4 w-4" aria-hidden="true" />
                            {t("equipment.startMaintenance")}
                          </Button>
                        )
                      ) : null}
                      {gerencia ? (
                        <button
                          type="button"
                          title={t("equipment.edit")}
                          aria-label={t("equipment.editNamed", { name: item.name })}
                          onClick={() => abrirEdicao(item)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted transition hover:bg-primary-soft hover:text-primary"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                </Card>
              );
            })}
          </section>
          )}
        </>
      ) : (
        <Card>
          <p className="text-lg font-semibold text-muted">{t("equipment.none")}</p>
        </Card>
      )}

      {erro && !modalAberto ? (
        <p className="mt-4 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">
          {erro}
        </p>
      ) : null}

      {iniciarEm ? (
        <StartMaintenanceModal
          equipment={iniciarEm}
          timezone={timezone}
          onClose={() => setIniciarEm(null)}
          onScheduled={profile?.role === "coordinator" ? (bloco) => {
            setAvisoManutencao(t("start.scheduleSuccess", {
              name: iniciarEm.name,
              from: formatMaintenanceDateTime(bloco.starts_at, timezone),
              to: formatMaintenanceDateTime(bloco.ends_at, timezone),
            }));
            setIniciarEm(null);
          } : undefined}
          onDone={async () => {
            setIniciarEm(null);
            await recarregar();
          }}
        />
      ) : null}

      {liberarEm ? (
        <EndMaintenanceModal
          equipment={liberarEm}
          episode={getOpenEpisode(episodes, liberarEm.id)}
          timezone={timezone}
          onClose={() => setLiberarEm(null)}
          onDone={async () => {
            setLiberarEm(null);
            await recarregar();
          }}
        />
      ) : null}

      {reportarEm || novoChamado ? (
        <ReportProblemModal
          equipment={reportarEm}
          equipmentList={equipmentList}
          countOpen={(equipmentId) => countOpenRequests(requests, equipmentId)}
          onClose={fecharChamado}
          onDone={async () => {
            setReportarEm(null);
            await recarregar();
            setSearchParams({ vista: "chamados" }, { replace: true });
          }}
        />
      ) : null}

      {dedicarEm ? (
        <DedicationModal
          equipmentId={dedicarEm.id}
          equipmentName={dedicarEm.name}
          dedications={dedications}
          today={hoje}
          onChanged={async () => setDedications(await listDedications())}
          onClose={() => setDedicarEm(null)}
        />
      ) : null}

      {historicoDe ? (
        <MaintenanceHistoryModal
          equipment={historicoDe}
          episodes={episodes.filter((episode) => episode.equipment_id === historicoDe.id)}
          timezone={timezone}
          onClose={() => setHistoricoDe(null)}
        />
      ) : null}

      {modalAberto && form ? (
        <Modal
          title={emEdicao ? t("equipment.edit") : t("equipment.register")}
          description={t("equipment.formHint")}
          onClose={fecharModal}
          wide
        >
          <form className="grid gap-4" onSubmit={salvarEquipamento}>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-base font-semibold text-text">
                {t("equipment.name")}
                <input
                  className={inputClassName}
                  required
                  value={form.name}
                  onChange={(event) => atualizarForm({ name: event.target.value })}
                />
              </label>
              <div className="grid gap-2">
                <div className="flex items-baseline justify-between gap-2 text-base font-semibold text-text">
                  <label htmlFor="equipamento-tipo">{t("equipment.type")}</label>
                  <button
                    type="button"
                    className="text-sm font-semibold text-primary underline"
                    onClick={() => setNovoTipo((current) => (current ? null : { name: "", name_en: "", name_es: "", uses_material: false }))}
                  >
                    {t("equipment.newType")}
                  </button>
                </div>
                <select
                  id="equipamento-tipo"
                  className={inputClassName}
                  required
                  value={form.type_id}
                  onChange={(event) => atualizarForm({ type_id: event.target.value })}
                >
                  <option value="" disabled>
                    {t("equipment.select")}
                  </option>
                  {types.map((type) => (
                    <option key={type.id} value={type.id}>
                      {localizedName(type)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {novoTipo ? (
              <div className="grid gap-3 rounded-lg border border-border bg-background p-4 sm:grid-cols-2 sm:items-end">
                <label className="grid gap-2 text-sm font-semibold text-text">
                  {t("equipment.typeName")}
                  <input
                    className={inputClassName}
                    value={novoTipo.name}
                    onChange={(event) => setNovoTipo({ ...novoTipo, name: event.target.value })}
                  />
                </label>
                <label className="grid gap-2 text-sm font-semibold text-text">
                  {t("translations.en")}
                  <input
                    className={inputClassName}
                    value={novoTipo.name_en}
                    onChange={(event) => setNovoTipo({ ...novoTipo, name_en: event.target.value })}
                  />
                </label>
                <label className="grid gap-2 text-sm font-semibold text-text">
                  {t("translations.es")}
                  <input
                    className={inputClassName}
                    value={novoTipo.name_es}
                    onChange={(event) => setNovoTipo({ ...novoTipo, name_es: event.target.value })}
                  />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-text">
                  <input
                    checked={novoTipo.uses_material}
                    className="h-4 w-4 accent-primary"
                    type="checkbox"
                    onChange={(event) => setNovoTipo({ ...novoTipo, uses_material: event.target.checked })}
                  />
                  {t("equipment.usesMaterial")}
                </label>
                <Button disabled={salvando} onClick={cadastrarTipo}>
                  {t("equipment.registerType")}
                </Button>
              </div>
            ) : null}

            <div className="grid items-start gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-base font-semibold text-text">
                {t("equipment.model")}
                <input className={inputClassName} value={form.model} onChange={(event) => atualizarForm({ model: event.target.value })} />
              </label>
              <label className="grid gap-2 text-base font-semibold text-text">
                {t("equipment.assetOrId")}
                <input
                  className={inputClassName}
                  value={form.asset_tag}
                  onChange={(event) => atualizarForm({ asset_tag: event.target.value })}
                />
              </label>
            </div>

            <div className="grid items-start gap-4 sm:grid-cols-2">
              <label className="grid gap-2 text-base font-semibold text-text">
                {t("equipment.location")}
                <input className={inputClassName} value={form.location} onChange={(event) => atualizarForm({ location: event.target.value })} />
              </label>
              <label className="grid gap-2 text-base font-semibold text-text">
                {t("equipment.state")}
                <select
                  className={inputClassName}
                  disabled={form.status === "maintenance" || form.status === "stopped"}
                  value={form.status}
                  onChange={(event) => atualizarForm({ status: event.target.value as EquipmentStatus })}
                >
                  {(form.status === "maintenance" || form.status === "stopped" ? ([form.status] as EquipmentStatus[]) : statusOptions).map((status) => (
                    <option key={status} value={status}>
                      {getEquipmentStatusLabel(status)}
                    </option>
                  ))}
                </select>
                {form.status === "maintenance" || form.status === "stopped" ? (
                  <span className="text-sm font-normal text-muted">{t("equipment.releaseHint")}</span>
                ) : null}
              </label>
            </div>

            <div className="grid gap-2">
              <p className="text-base font-semibold text-text">{t("equipment.photo")}</p>
              <div className="flex flex-wrap items-center gap-3">
                {(novaFoto?.preview ?? (removerFoto ? null : emEdicao?.photo_url)) ? (
                  <img
                    src={novaFoto?.preview ?? emEdicao?.photo_url ?? ""}
                    alt={t("equipment.photoAlt", { name: form.name || t("equipment.photo") })}
                    className="h-24 w-32 rounded-lg border border-border object-cover"
                  />
                ) : (
                  <span className="inline-flex h-24 w-24 items-center justify-center rounded-lg border border-dashed border-border text-muted">
                    <ImagePlus className="h-6 w-6" aria-hidden="true" />
                  </span>
                )}
                <div className="grid gap-2">
                  <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-xl border border-primary bg-surface px-4 text-sm font-semibold text-primary transition hover:bg-primary-soft">
                    {novaFoto || (emEdicao?.photo_url && !removerFoto) ? t("equipment.photoChange") : t("equipment.photoChoose")}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(event) => {
                        escolherFoto(event.target.files);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  {novaFoto || (emEdicao?.photo_url && !removerFoto) ? (
                    <button
                      type="button"
                      className="w-fit text-sm font-semibold text-danger-dark underline"
                      onClick={() => {
                        if (novaFoto) URL.revokeObjectURL(novaFoto.preview);
                        setNovaFoto(null);
                        setRemoverFoto(true);
                      }}
                    >
                      {t("equipment.photoRemove")}
                    </button>
                  ) : null}
                </div>
              </div>
              <p className="text-sm text-muted">{t("equipment.photoHint")} {t("imageEditor.equipmentHint")}</p>
              {fotoParaAjustar ? (
                <ImageEditor
                  file={fotoParaAjustar}
                  aspects={[{ label: "imageEditor.wide", value: 4 / 3 }]}
                  allowFit
                  format="image/jpeg"
                  maxSide={1200}
                  hint={t("imageEditor.equipmentHint")}
                  onCancel={() => setFotoParaAjustar(null)}
                  onDone={usarFoto}
                />
              ) : null}
            </div>

            <label className="grid gap-2 text-base font-semibold text-text">
              {t("equipment.notes")}
              <textarea
                className={`${inputClassName} min-h-24 py-3`}
                value={form.notes}
                onChange={(event) => atualizarForm({ notes: event.target.value })}
              />
            </label>

            {tipoDoForm?.uses_material ? (
              <fieldset className="grid gap-3 rounded-lg border border-border bg-background p-4">
                <legend className="px-1 text-base font-semibold text-text">{t("equipment.compatibleMaterials")}</legend>
                {materials.length > 0 ? (
                  <button
                    type="button"
                    className="w-fit text-sm font-semibold text-primary underline"
                    onClick={() => atualizarForm({ materialIds: form.materialIds.length === materials.length ? [] : materials.map((material) => material.id) })}
                  >
                    {form.materialIds.length === materials.length ? t("equipment.clearMaterials") : t("equipment.selectAllMaterials")}
                  </button>
                ) : null}
                {materials.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {materials.map((material) => {
                      const selecionado = form.materialIds.includes(material.id);
                      return (
                        <label
                          key={material.id}
                          className={[
                            "inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition",
                            selecionado
                              ? "border-primary bg-primary-soft text-primary-dark"
                              : "border-border bg-surface text-muted hover:border-primary",
                          ].join(" ")}
                        >
                          <input
                            checked={selecionado}
                            className="h-4 w-4 accent-primary"
                            onChange={() => alternarMaterial(material.id)}
                            type="checkbox"
                          />
                          {material.name}
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <p className="rounded-md border border-dashed border-border bg-surface p-3 text-base text-muted">
                    {t("equipment.registerMaterialsFirst")}
                  </p>
                )}
              </fieldset>
            ) : null}

            {erro ? (
              <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
            ) : null}

            <div className="mt-2 flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-end">
              <Button variant="ghost" onClick={fecharModal}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={salvando}>
                {salvando ? t("common.saving") : t("equipment.saveEquipment")}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
