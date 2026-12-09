import { DedicationModal } from "../components/equipamentos/DedicationModal";
import { dedicationsOnDay, formatDay, type EquipmentDedication } from "../lib/dedications";
import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  Plus,
  X,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { EditMaintenanceBlockModal } from "../components/equipamentos/EditMaintenanceBlockModal";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { ReportProblemModal } from "../components/equipamentos/ReportProblemModal";
import { BookingEquipmentPicker, type EquipmentOption } from "../components/reservas/BookingEquipmentPicker";
import { DayBookingsList } from "../components/reservas/DayBookingsList";
import { WeekTimeline } from "../components/reservas/WeekTimeline";
import { DayTimeline } from "../components/reservas/DayTimeline";
import { DelayModal } from "../components/reservas/DelayModal";
import { ExtendBookingModal } from "../components/reservas/ExtendBookingModal";
import { MachineQueue, ResultsToReport } from "../components/reservas/MachineQueue";
import { ReleasedResultModal } from "../components/reservas/ReleasedResultModal";
import { FailureModal } from "../components/reservas/FailureModal";
import { InProgressBookings } from "../components/reservas/InProgressBookings";
import { OccupiedTimeFields, type OccupiedField } from "../components/reservas/OccupiedTimeFields";
import { SlicedFilePicker } from "../components/reservas/SlicedFilePicker";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Alert } from "../components/ui/Alert";
import { getLocale, localizedName, useT } from "../i18n";
import { BookingFiltersBar } from "../components/reservas/BookingFiltersBar";
import {
  bookingMatchesFilters,
  filterEquipment,
  readBookingFilters,
  sanitizeBookingFilters,
  writeBookingFilters,
  type BookingFilters,
} from "../lib/bookingFilters";
import { Field } from "../components/ui/Field";
import { Input } from "../components/ui/Input";
import { Modal } from "../components/ui/Modal";
import { ProjectName } from "../components/projetos/ProjectName";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../lib/auth";
import { useCurrentProfile } from "../lib/currentUser";
import { useLabClock } from "../lib/labClock";
import {
  formatAmount,
  getSpoolLabel,
  getSpoolsForBooking,
  parseAmount,
  type MaterialSpool,
} from "../lib/inventory";
import { countOpenRequests, type MaintenanceRequest } from "../lib/maintenanceRequests";
import { isProjectOpen, type Project } from "../lib/projects";
import { matchesPrinterModel, matchMaterialByType, suggestPrintTitle, toBookingFileInfo, type Project3mf } from "../lib/gcode3mf";
import {
  reservaExigeAprovacao,
  calcularDuracaoEmprestimo,
  calcularDuracaoMinutos,
  calcularTempoOcupado,
  getTempoOcupadoDaReserva,
  parseTempoDeImpressao,
  IMPRESSAO_MAXIMA_MINUTOS,
  PREPARO_PADRAO_MINUTOS,
  sugerirFolga,
  criarDataNoFuso,
  findConflictingBooking,
  findConflictingMaintenanceBlock,
  getHojeNoFuso,
  getReservasEsperandoMaquina,
  getResultadosPorInformar,
  getDataNoFuso,
  getHorarioNoFuso,
  getInicioAgora,
  INICIO_AGORA,
  isAwaitingCompletion,
  getMensagemErroReserva,
  getTimezonePadrao,
  intervalosSeCruzam,
  equipmentAcceptsMaterial,
  canManage,
  equipmentUsesMaterial,
  reservaApareceNaAgenda,
  reservaBloqueiaHorario,
  reservaPodeSerEditada,
  type BookingStatus,
  type LabSchedulePeriod,
  type MaintenanceBlock,
  type Material,
  type Equipment,
  type EquipmentBooking,
  type EquipmentMaterial,
  type FailureReason,
  type TempoOcupado,
  type PublicProfile,
  somarDias,
} from "../lib/domain";
import {
  cancelBooking,
  createBooking,
  linkBookingRetry,
  listBookings,
  listMaintenanceRequests,
  listLabSchedulePeriods,
  deleteMaintenanceBlock,
  listMaintenanceBlocks,
  deleteDedication,
  listDedications,
  listMaterials,
  listEquipmentMaterials,
  listEquipment,
  listProfiles,
  listProjects,
  listSpools,
  recordBookingUsage,
  rejectBooking,
  releaseMachine,
  setBookingFileInfo,
  setBookingPrintTitle,
  setBookingTask,
  setBookingStatus,
  updateBooking,
} from "../lib/supabaseRepository";

function formatarDataHora(valor: string | undefined, timezone: string) {
  if (!valor) {
    return "";
  }

  return new Intl.DateTimeFormat(getLocale(), {
    timeZone: timezone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(valor));
}

function formatarHorario(valor: string | undefined, timezone: string) {
  if (!valor) {
    return "";
  }

  return new Intl.DateTimeFormat(getLocale(), {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(valor));
}

type FormularioReserva = {
  project_id: string;
  material_id: string;
  spool_id: string;
  /** Equipamento que não imprime: duração em horas. */
  duration_hours: string;
  /** Impressora: tempo do fatiador. */
  print_hours: string;
  print_minutes: string;
  /** Ajustes do tempo ocupado; nulo é o sugerido (30 min, 10% da impressão, o resfriamento do material). */
  preparo: string | null;
  folga: string | null;
  resfriamento: string | null;
  /** Equipamento que não imprime: empréstimo de vários dias, com data e hora de devolução. */
  multi_day: boolean;
  return_date: string;
  return_time: string;
  pickup_location: string;
  reservation_date: string;
  starts_at: string;
  equipment_id: string;
  notes: string;
  /** Título da impressão; `tituloAuto` é verdadeiro enquanto veio do arquivo fatiado e a pessoa não mexeu. */
  titulo: string;
  tituloAuto: boolean;
};

const reservaVazia: FormularioReserva = {
  project_id: "",
  material_id: "",
  spool_id: "",
  duration_hours: "",
  print_hours: "",
  print_minutes: "",
  preparo: null,
  folga: null,
  resfriamento: null,
  multi_day: false,
  return_date: "",
  return_time: "",
  pickup_location: "",
  reservation_date: "",
  starts_at: "",
  equipment_id: "",
  notes: "",
  titulo: "",
  tituloAuto: false,
};

// Preenche a duração do formulário a partir de uma reserva (editar ou refazer). Reserva antiga de impressora, sem o
// detalhamento, volta com a duração toda como impressão e sem acréscimos, para o total não mudar.
function camposDeDuracao(reserva: EquipmentBooking, imprime: boolean, timezone: string): Partial<FormularioReserva> {
  if (imprime) {
    const tempo = getTempoOcupadoDaReserva(reserva);
    const impressao = tempo?.print ?? reserva.estimated_duration_minutes;
    return {
      print_hours: Math.floor(impressao / 60) > 0 ? String(Math.floor(impressao / 60)) : "",
      print_minutes: impressao % 60 > 0 ? String(impressao % 60) : "",
      preparo: String(tempo?.setup ?? 0),
      folga: String(tempo?.buffer ?? 0),
      resfriamento: String(tempo?.cooldown ?? 0),
    };
  }
  if (reserva.estimated_duration_minutes > 24 * 60) {
    const fim = new Date(reserva.ends_at);
    return { multi_day: true, return_date: getDataNoFuso(fim, timezone), return_time: getHorarioNoFuso(fim, timezone) };
  }
  return { duration_hours: String(reserva.estimated_duration_minutes / 60) };
}

const campoClassName =
  "min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text outline-none transition focus:border-primary";

const setaDataClassName =
  "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-text transition hover:border-primary hover:text-primary";

export function Reservas() {
  const t = useT();
  const [searchParams, setSearchParams] = useSearchParams();
  const reservaDestacadaId = searchParams.get("reserva");
  const navigate = useNavigate();
  // Reserva aberta a partir de uma tarefa: o projeto vem da tarefa, a reserva fica ligada a ela e, depois de salvar,
  // a pessoa volta para a tarefa.
  const [tarefaLigada, setTarefaLigada] = useState<{ taskId: string; projectId: string; volta: string } | null>(null);
  const tarefaDoLink = searchParams.get("novaParaTarefa");
  const { labSettings } = useAuth();
  const timezone = labSettings?.timezone || getTimezonePadrao();
  const { currentProfile } = useCurrentProfile();
  const isCoordinator = currentProfile?.role === "coordinator";
  const [bookings, setBookings] = useState<EquipmentBooking[]>([]);
  const [maintenanceBlocks, setMaintenanceBlocks] = useState<MaintenanceBlock[]>([]);
  const [dedications, setDedications] = useState<EquipmentDedication[]>([]);
  const [dedicarAberto, setDedicarAberto] = useState(false);
  const [dedicarEm, setDedicarEm] = useState("");
  const [manutencaoEmEdicao, setManutencaoEmEdicao] = useState<MaintenanceBlock | null>(null);
  const [manutencaoParaRemover, setManutencaoParaRemover] = useState<MaintenanceBlock | null>(null);
  const [dedicacaoParaRemover, setDedicacaoParaRemover] = useState<EquipmentDedication | null>(null);
  const [vistaLinha, setVistaLinha] = useState<"dia" | "semana">("dia");
  const [equipmentList, setEquipmentList] = useState<Equipment[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [spools, setSpools] = useState<MaterialSpool[]>([]);
  const [usoPendente, setUsoPendente] = useState<{ reserva: EquipmentBooking; status: BookingStatus } | null>(null);
  const [quantidadeUso, setQuantidadeUso] = useState("");
  // Falha em andamento: primeiro o motivo, depois o que fazer (reimprimir, abrir chamado).
  const [falha, setFalha] = useState<{ reserva: EquipmentBooking; motivo: FailureReason | null; observacao: string; chamadoAberto: boolean } | null>(null);
  // Chamados existentes, carregados só quando a pessoa vai abrir um a partir da falha.
  const [chamadosParaFalha, setChamadosParaFalha] = useState<MaintenanceRequest[] | null>(null);
  const [reservaParaEstender, setReservaParaEstender] = useState<EquipmentBooking | null>(null);
  // Arquivo fatiado lido no navegador (só os dados): a mesa escolhida e se todas viram reservas em fila.
  const [arquivo, setArquivo] = useState<Project3mf | null>(null);
  const [mesa, setMesa] = useState(1);
  const [todasAsMesas, setTodasAsMesas] = useState(false);
  const [reservaComAtraso, setReservaComAtraso] = useState<EquipmentBooking | null>(null);
  const [resultadoParaInformar, setResultadoParaInformar] = useState<EquipmentBooking | null>(null);
  // Tipo de equipamento mostrado na lista do formulário; vazio mostra todos.
  const [tipoDoFormulario, setTipoDoFormulario] = useState("");
  // Reserva que falhou e está sendo refeita pelo formulário.
  const [refazendo, setRefazendo] = useState<string | null>(null);
  // Remarcando por problema na máquina: ela não pode ser escolhida de novo neste formulário.
  const [maquinaComFalha, setMaquinaComFalha] = useState<string | null>(null);
  const [equipmentMaterials, setEquipmentMaterials] = useState<EquipmentMaterial[]>(
    [],
  );
  const [schedulePeriods, setSchedulePeriods] = useState<LabSchedulePeriod[]>([]);
  const [dataAgenda, setDataAgenda] = useState(getHojeNoFuso(timezone));
  const [reservaSelecionadaId, setReservaSelecionadaId] = useState<string | null>(null);
  // Faz a tela se atualizar com o passar do tempo (linha do "agora", horários passados, aguardando finalização).
  useLabClock();
  const [modalAberto, setModalAberto] = useState(false);
  const [reservaEmEdicao, setReservaEmEdicao] = useState<EquipmentBooking | null>(null);
  const [reservaParaCancelar, setReservaParaCancelar] =
    useState<EquipmentBooking | null>(null);
  const [reservaParaRejeitar, setReservaParaRejeitar] =
    useState<EquipmentBooking | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [novaReserva, setNovaReserva] = useState<FormularioReserva>(reservaVazia);

  async function carregarDados() {
    const [
      bookingsData,
      maintenanceData,
      equipmentData,
      profilesData,
      materialsData,
      equipmentMaterialsData,
      schedulePeriodsData,
      projectsData,
      spoolsData,
    ] = await Promise.all([
      listBookings(),
      listMaintenanceBlocks(),
      listEquipment(),
      listProfiles(),
      listMaterials(),
      listEquipmentMaterials(),
      listLabSchedulePeriods(),
      listProjects(),
      listSpools(),
    ]);

    setBookings(bookingsData);
    setDedications(await listDedications());
    setMaintenanceBlocks(maintenanceData);
    setEquipmentList(equipmentData);
    setProfiles(profilesData);
    setMaterials(materialsData);
    setEquipmentMaterials(equipmentMaterialsData);
    setSchedulePeriods(schedulePeriodsData);
    setProjects(projectsData);
    setSpools(spoolsData);
  }

  useEffect(() => {
    let ativo = true;

    carregarDados().catch((error) => {
      if (ativo) {
        setErro(error instanceof Error ? error.message : t("bookings.loadError"));
      }
    });

    return () => {
      ativo = false;
    };
  }, []);

  // Link do sino do coordenador (/reservas?reserva=<id>): muda a data da agenda
  // para o dia da reserva, rola até o card e mantém o destaque enquanto o
  // parâmetro estiver presente.
  useEffect(() => {
    if (!reservaDestacadaId || bookings.length === 0) {
      return;
    }

    const reserva = bookings.find((item) => item.id === reservaDestacadaId);
    if (!reserva) {
      return;
    }

    setDataAgenda(getDataNoFuso(new Date(reserva.starts_at), timezone));

    // Espera a lista da nova data aparecer antes de rolar até a reserva.
    window.setTimeout(() => document.getElementById(`reserva-${reservaDestacadaId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reservaDestacadaId, bookings]);

  // Link da tarefa (/reservas?novaParaTarefa=<tarefa>&projeto=<projeto>&volta=<endereço>): abre a reserva nova, com o
  // projeto da tarefa e ligada a ela. O endereço de volta só vale dentro do site.
  useEffect(() => {
    if (!tarefaDoLink || !currentProfile || equipmentList.length === 0 || projects.length === 0) return;
    const projectId = searchParams.get("projeto") ?? "";
    const volta = searchParams.get("volta") ?? "";
    const next = new URLSearchParams(searchParams);
    ["novaParaTarefa", "projeto", "volta"].forEach((chave) => next.delete(chave));
    setSearchParams(next, { replace: true });
    if (!projects.some((projeto) => projeto.id === projectId && isProjectOpen(projeto.status))) return;
    abrirModal();
    setNovaReserva((reserva) => ({ ...reserva, project_id: projectId }));
    setTarefaLigada({ taskId: tarefaDoLink, projectId, volta: volta.startsWith("/") && !volta.startsWith("//") ? volta : `/projetos/${projectId}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefaDoLink, currentProfile, equipmentList.length, projects.length]);

  function limparReservaDestacada() {
    if (reservaDestacadaId) {
      // Só o destaque sai da URL; os filtros escolhidos continuam.
      const next = new URLSearchParams(searchParams);
      next.delete("reserva");
      setSearchParams(next, { replace: true });
    }
  }

  const impressorasAtivas = useMemo(
    () => equipmentList.filter((equipment) => equipment.status === "active"),
    [equipmentList],
  );

  const materiaisAtivos = useMemo(
    () => materials.filter((material) => material.is_active),
    [materials],
  );

  const reservasPendentes = useMemo(() => {
    return bookings
      .filter((reserva) => reserva.status === "pending")
      .sort(
        (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
      );
  }, [bookings]);

  const reservasPorImpressora = useMemo(() => {
    return bookings.reduce<Record<string, EquipmentBooking[]>>(
      (mapa, reserva) => {
        mapa[reserva.equipment_id] = [...(mapa[reserva.equipment_id] ?? []), reserva];
        return mapa;
      },
      {},
    );
  }, [bookings]);

  const manutencoesPorImpressora = useMemo(() => {
    return maintenanceBlocks.reduce<Record<string, MaintenanceBlock[]>>((mapa, block) => {
      mapa[block.equipment_id] = [...(mapa[block.equipment_id] ?? []), block];
      return mapa;
    }, {});
  }, [maintenanceBlocks]);

  const hoje = getHojeNoFuso(timezone);
  const comecaAgora = novaReserva.starts_at === INICIO_AGORA;
  const inicioSelecionado = comecaAgora
    ? getInicioAgora(new Date())
    : novaReserva.reservation_date && novaReserva.starts_at
      ? criarDataNoFuso(novaReserva.reservation_date, novaReserva.starts_at, timezone)
      : null;
  const equipamentoEscolhido = getEquipamento(novaReserva.equipment_id);
  const usaMaterial = equipmentUsesMaterial(equipamentoEscolhido);
  // O formulário segue o equipamento escolhido ou, antes disso, o tipo filtrado; sem nenhum dos dois não há o que perguntar.
  const tipoDoModo = equipamentoEscolhido?.type ?? (tipoDoFormulario ? equipmentList.find((item) => item.type_id === tipoDoFormulario)?.type : undefined);
  const modoDefinido = Boolean(equipamentoEscolhido || tipoDoModo);
  const modoImpressao = modoDefinido && Boolean(tipoDoModo?.uses_material);
  const impressaoMinutos = parseTempoDeImpressao(novaReserva.print_hours, novaReserva.print_minutes);
  const materialEscolhido = materials.find((item) => item.id === novaReserva.material_id);
  // O material vem depois do equipamento: só entram os que a impressora escolhida aceita.
  const materiaisDoEquipamento = equipamentoEscolhido ? materiaisAtivos.filter((material) => equipmentAcceptsMaterial(equipmentMaterials, equipamentoEscolhido.id, material.id)) : [];
  const campoDeMinutos = (ajuste: string | null, sugerido: number) => (ajuste === null ? sugerido : ajuste.trim() === "" ? 0 : Number(ajuste));
  const tempoOcupado: TempoOcupado | null =
    impressaoMinutos === null
      ? null
      : {
          print: impressaoMinutos,
          setup: campoDeMinutos(novaReserva.preparo, PREPARO_PADRAO_MINUTOS),
          buffer: campoDeMinutos(novaReserva.folga, sugerirFolga(impressaoMinutos)),
          cooldown: campoDeMinutos(novaReserva.resfriamento, materialEscolhido?.cooldown_minutes ?? 0),
        };
  const ocupacaoDaImpressora = tempoOcupado ? calcularTempoOcupado(tempoOcupado) : null;
  const devolucaoSelecionada = novaReserva.multi_day && novaReserva.return_date && novaReserva.return_time ? criarDataNoFuso(novaReserva.return_date, novaReserva.return_time, timezone) : null;
  const duracaoMinutos = !modoDefinido
    ? null
    : modoImpressao
    ? ocupacaoDaImpressora
    : novaReserva.multi_day
      ? inicioSelecionado && devolucaoSelecionada
        ? calcularDuracaoEmprestimo(inicioSelecionado, devolucaoSelecionada)
        : null
      : calcularDuracaoMinutos(novaReserva.duration_hours);
  const textosDeAjuste: Record<OccupiedField, string> = {
    preparo: novaReserva.preparo ?? String(PREPARO_PADRAO_MINUTOS),
    folga: novaReserva.folga ?? String(sugerirFolga(impressaoMinutos ?? 0)),
    resfriamento: novaReserva.resfriamento ?? String(materialEscolhido?.cooldown_minutes ?? 0),
  };
  const fimSelecionado =
    inicioSelecionado && duracaoMinutos
      ? new Date(inicioSelecionado.getTime() + duracaoMinutos * 60 * 1000)
      : null;

  function getEquipamento(equipmentId: string) {
    return equipmentList.find((item) => item.id === equipmentId);
  }

  // Só impressora (tipo que usa material) tem impressão que falha, reimpressão e abatimento de material.
  function equipamentoImprime(equipmentId: string) {
    return equipmentUsesMaterial(getEquipamento(equipmentId));
  }

  // Equipamento cujo tipo não usa material (scanner, cortadora...) aceita a reserva sem material.
  function impressoraAceitaMaterial(equipmentId: string, materialId: string) {
    if (!equipmentUsesMaterial(getEquipamento(equipmentId))) return true;
    return equipmentAcceptsMaterial(equipmentMaterials, equipmentId, materialId);
  }

  function horarioSelecionadoJaPassou() {
    if (!inicioSelecionado) {
      return false;
    }

    return inicioSelecionado.getTime() < Date.now();
  }

  // Editing a booking whose start already passed is allowed as long as the
  // start time itself is left untouched (name/material/equipment only).
  const inicioMantidoOriginal =
    Boolean(reservaEmEdicao) &&
    Boolean(inicioSelecionado) &&
    inicioSelecionado!.getTime() === new Date(reservaEmEdicao!.starts_at).getTime();

  function horarioSelecionadoValido() {
    return !horarioSelecionadoJaPassou() || inicioMantidoOriginal;
  }

  function getNomeResponsavel(profileId?: string) {
    if (!profileId) {
      return t("bookings.noUser");
    }

    return (
      profiles.find((profile) => profile.id === profileId)?.full_name ??
      t("bookings.removedUser")
    );
  }

  function getNomeImpressora(equipmentId: string) {
    return (
      equipmentList.find((equipment) => equipment.id === equipmentId)?.name ??
      t("bookings.removedEquipment")
    );
  }

  // Clique num horário livre da linha do tempo: abre o formulário com data, início e equipamento.
  function reservarNoHorario(equipmentId: string, horario: string) {
    abrirModal();
    if (!currentProfile) return;
    setNovaReserva((reserva) => ({
      ...reserva,
      reservation_date: dataAgenda,
      starts_at: horario,
      equipment_id: equipmentId,
    }));
  }

  function selecionarReserva(reservaId: string) {
    setReservaSelecionadaId(reservaId);
    // A reserva de outro dia que aguarda finalização só está no quadro "Em andamento".
    const alvo = document.getElementById(`reserva-${reservaId}`) ?? document.getElementById(`andamento-${reservaId}`);
    alvo?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Clique numa reserva em andamento: mostra o dia dela na linha do tempo, destaca o bloco e rola até ele.
  function destacarNaLinhaDoTempo(reserva: EquipmentBooking) {
    limparReservaDestacada();
    // Quem aguarda finalização também aparece hoje, mesmo tendo começado antes.
    const aparece = caiNoDia(reserva) || (isAwaitingCompletion(reserva, new Date()) && dataAgenda === getHojeNoFuso(timezone));
    if (!aparece) setDataAgenda(getDataNoFuso(new Date(reserva.starts_at), timezone));
    setReservaSelecionadaId(reserva.id);
    window.setTimeout(
      () =>
        (document.getElementById(`linha-${reserva.id}`) ?? document.getElementById(`linha-espera-${reserva.id}`))?.scrollIntoView({
          behavior: "smooth",
          block: "center",
          inline: "center",
        }),
      100,
    );
  }

  function abrirModal() {
    setArquivo(null);
    setTodasAsMesas(false);
    if (!currentProfile) {
      setErro(t("bookings.errSignIn"));
      return;
    }

    if (impressorasAtivas.length === 0) {
      setErro(t("bookings.errNoEquipment"));
      return;
    }

    setErro("");
    setReservaEmEdicao(null);
    setRefazendo(null);
    setMaquinaComFalha(null);
    // Com um tipo filtrado na página, o formulário já abre nele.
    setTipoDoFormulario(filtros.typeId);
    const hojeNoLab = getHojeNoFuso(timezone);
    setNovaReserva((reserva) => ({ ...reserva, reservation_date: dataAgenda > hojeNoLab ? dataAgenda : hojeNoLab }));
    setModalAberto(true);
  }

  function podeGerenciarReserva(reserva: EquipmentBooking) {
    return isCoordinator || currentProfile?.id === reserva.profile_id;
  }

  function abrirEdicao(reserva: EquipmentBooking) {
    if (!podeGerenciarReserva(reserva) || !reservaPodeSerEditada(reserva)) return;
    setReservaEmEdicao(reserva);
    setNovaReserva({
      ...reservaVazia,
      project_id: reserva.project_id ?? "",
      material_id: reserva.material_id ?? "",
      spool_id: reserva.spool_id ?? "",
      ...camposDeDuracao(reserva, equipmentUsesMaterial(getEquipamento(reserva.equipment_id)), timezone),
      pickup_location: reserva.pickup_location ?? "",
      reservation_date: getDataNoFuso(new Date(reserva.starts_at), timezone),
      starts_at: getHorarioNoFuso(new Date(reserva.starts_at), timezone),
      equipment_id: reserva.equipment_id,
      notes: reserva.notes ?? "",
      titulo: reserva.print_title ?? "",
    });
    setErro("");
    setModalAberto(true);
  }

  // Nova tentativa de uma impressão que falhou: o formulário abre preenchido, começando agora.
  function refazerReserva(reserva: EquipmentBooking, trocarMaquina: boolean, ligar = true) {
    setFalha(null);
    abrirModal();
    if (!currentProfile) return;
    const projeto = projects.find((item) => item.id === reserva.project_id && isProjectOpen(item.status));
    const rolo =
      projeto && reserva.material_id
        ? getSpoolsForBooking(spools, reserva.material_id, projeto.id, null).find((item) => item.id === reserva.spool_id)
        : undefined;
    setRefazendo(ligar ? reserva.id : null);
    setMaquinaComFalha(trocarMaquina ? reserva.equipment_id : null);
    setNovaReserva({
      ...reservaVazia,
      project_id: projeto?.id ?? "",
      material_id: reserva.material_id ?? "",
      spool_id: rolo?.id ?? "",
      ...camposDeDuracao(reserva, equipmentUsesMaterial(getEquipamento(reserva.equipment_id)), timezone),
      pickup_location: reserva.pickup_location ?? "",
      reservation_date: getHojeNoFuso(timezone),
      starts_at: INICIO_AGORA,
      equipment_id: trocarMaquina ? "" : reserva.equipment_id,
      notes: reserva.notes ?? "",
    });
  }

  async function abrirChamadoDaFalha() {
    try {
      setChamadosParaFalha(await listMaintenanceRequests());
    } catch {
      // A lista só serve para avisar de chamados repetidos: sem ela o chamado ainda pode ser aberto.
      setChamadosParaFalha([]);
    }
  }

  function fecharModal() {
    setTarefaLigada(null);
    setModalAberto(false);
    setReservaEmEdicao(null);
    setRefazendo(null);
    setMaquinaComFalha(null);
    setErro("");
    setNovaReserva(reservaVazia);
    setTipoDoFormulario("");
    setArquivo(null);
    setTodasAsMesas(false);
  }

  // Preenche tempo e material com os dados de uma mesa do arquivo fatiado.
  function aplicarMesa(projeto: Project3mf, indice: number) {
    const plate = projeto.plates.find((item) => item.index === indice);
    if (!plate) return;
    const minutos = plate.printMinutes <= IMPRESSAO_MAXIMA_MINUTOS ? plate.printMinutes : null;
    const material = matchMaterialByType(equipamentoEscolhido ? materiaisDoEquipamento : materiaisAtivos, plate.filaments[0]?.type);
    setErro("");
    setMesa(indice);
    setNovaReserva((reserva) => ({
      ...reserva,
      print_hours: minutos && Math.floor(minutos / 60) > 0 ? String(Math.floor(minutos / 60)) : "",
      print_minutes: minutos && minutos % 60 > 0 ? String(minutos % 60) : "",
      preparo: null,
      folga: null,
      resfriamento: null,
      ...(reserva.titulo && !reserva.tituloAuto ? {} : { titulo: suggestPrintTitle(projeto, plate) ?? "", tituloAuto: true }),
      ...(material && material.id !== reserva.material_id ? { material_id: material.id, spool_id: "", resfriamento: null } : {}),
    }));
  }

  // A escolha vale a qualquer momento e não se perde ao mudar os outros campos; o que impedir a reserva aparece na
  // própria linha do equipamento e junto dos botões.
  function escolherTipoDoFormulario(typeId: string) {
    setTipoDoFormulario(typeId);
    // O equipamento escolhido que não é do tipo novo sai da escolha, para não ficar escondido.
    const escolhido = getEquipamento(novaReserva.equipment_id);
    if (typeId && escolhido && escolhido.type_id !== typeId) setNovaReserva((reserva) => ({ ...reserva, equipment_id: "" }));
  }

  function selecionarImpressora(equipment: Equipment, projeto: Project3mf | null = arquivo, indice = mesa) {
    setErro("");
    setNovaReserva((reserva) => {
      const aceita = !reserva.material_id || !equipmentUsesMaterial(equipment) || equipmentAcceptsMaterial(equipmentMaterials, equipment.id, reserva.material_id);
      // O material e o rolo escolhidos antes não servem para o equipamento novo.
      // Com um arquivo fatiado lido e sem material escolhido, o material do arquivo entra se só um dos da máquina combina.
      const doArquivo =
        projeto && !reserva.material_id
          ? matchMaterialByType(
              materiaisAtivos.filter((material) => equipmentAcceptsMaterial(equipmentMaterials, equipment.id, material.id)),
              projeto.plates.find((item) => item.index === indice)?.filaments[0]?.type,
            )
          : null;
      return {
        ...reserva,
        equipment_id: equipment.id,
        ...(aceita ? {} : { material_id: "", spool_id: "", resfriamento: null }),
        ...(doArquivo ? { material_id: doArquivo.id, spool_id: "", resfriamento: null } : {}),
      };
    });
  }

  const rolosDisponiveis = getSpoolsForBooking(
    spools,
    novaReserva.material_id,
    novaReserva.project_id,
    reservaEmEdicao?.spool_id ?? null,
  );
  function getOpcaoDeEquipamento(equipment: Equipment): EquipmentOption {
    const indisponivel = (label: string): EquipmentOption => ({ equipment, selectable: false, state: { label, variant: "danger" } });
    const livre = (label: string): EquipmentOption => ({ equipment, selectable: true, state: { label, variant: "success" } });

    if (equipment.id === maquinaComFalha) return indisponivel(t("failure.brokenMachine"));

    // Sem início ainda não há o que conferir. Sem duração, confere o primeiro meio-período.
    if (!inicioSelecionado || !horarioSelecionadoValido()) return { equipment, selectable: true, state: null };
    const fim = fimSelecionado ?? new Date(inicioSelecionado.getTime() + 30 * 60 * 1000);
    const manutencao = findConflictingMaintenanceBlock(manutencoesPorImpressora[equipment.id] ?? [], inicioSelecionado, fim);
    if (manutencao) return indisponivel(t("bookings.blockedUntil", { time: formatarDataHora(manutencao.ends_at, timezone) }));
    // Impressora reservada para um projeto nesses dias: só o projeto dela pode reservar.
    const primeiroDia = getDataNoFuso(inicioSelecionado, timezone);
    const ultimoDia = getDataNoFuso(new Date(fim.getTime() - 1), timezone);
    const dedicada = dedications.find((item) => item.equipment_id === equipment.id && item.starts_on <= ultimoDia && item.ends_on >= primeiroDia);
    if (dedicada && novaReserva.project_id && dedicada.project_id !== novaReserva.project_id) {
      return indisponivel(t("dedication.blockedFor", { project: dedicada.project_name, to: formatDay(dedicada.ends_on) }));
    }
    // Sem projeto escolhido ainda: avisa, e o bloqueio vem assim que o projeto for escolhido.
    if (dedicada && !novaReserva.project_id) {
      return { equipment, selectable: true, state: { label: t("dedication.blockedFor", { project: dedicada.project_name, to: formatDay(dedicada.ends_on) }), variant: "warning" } };
    }
    const conflito = findConflictingBooking(reservasPorImpressora[equipment.id] ?? [], inicioSelecionado, fim, reservaEmEdicao?.id);
    if (conflito) return indisponivel(t("bookings.busyUntil", { time: formatarDataHora(conflito.ends_at, timezone) }));
    // Pode reservar, mas com o aviso de que ninguém confirmou que a impressão anterior saiu da mesa.
    if (bookings.some((reserva) => reserva.equipment_id === equipment.id && isAwaitingCompletion(reserva, new Date()))) {
      return { equipment, selectable: true, state: { label: t("bookings.awaitingCompletion"), variant: "warning" } };
    }
    if (fimSelecionado) return livre(t("bookings.slotFree"));
    // Sem duração: diz até quando dá para usar, para ajudar a escolher o tempo.
    const proximo = [
      ...(reservasPorImpressora[equipment.id] ?? []).filter((reserva) => reservaBloqueiaHorario(reserva) && reserva.id !== reservaEmEdicao?.id),
      ...(manutencoesPorImpressora[equipment.id] ?? []),
    ]
      .map((item) => new Date(item.starts_at))
      .filter((inicio) => inicio > inicioSelecionado)
      .sort((a, b) => a.getTime() - b.getTime())[0];
    return livre(proximo ? t("bookings.freeUntil", { time: formatarDataHora(proximo.toISOString(), timezone) }) : t("bookings.slotFree"));
  }

  async function salvarReserva(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const projectId = novaReserva.project_id;

    if (
      !projectId ||
      (usaMaterial && !novaReserva.material_id) ||
      !novaReserva.reservation_date ||
      !novaReserva.starts_at ||
      !novaReserva.equipment_id ||
      !inicioSelecionado ||
      !fimSelecionado ||
      !duracaoMinutos
    ) {
      setErro(
        t("bookings.errFillAll"),
      );
      return;
    }

    if (!horarioSelecionadoValido()) {
      setErro(t("bookings.errPastBooking"));
      return;
    }

    if (!impressoraAceitaMaterial(novaReserva.equipment_id, novaReserva.material_id)) {
      setErro(t("bookings.errCompatible"));
      return;
    }

    try {
      setSalvando(true);
      const bookingParams = {
        equipmentId: novaReserva.equipment_id,
        materialId: usaMaterial ? novaReserva.material_id : null,
        spoolId: usaMaterial ? novaReserva.spool_id || null : null,
        projectId,
        // "Agora" é calculado no momento de salvar: o formulário pode ter ficado aberto por um tempo.
        startsAt: (comecaAgora ? getInicioAgora(new Date()) : inicioSelecionado).toISOString(),
        durationMinutes: duracaoMinutos,
        notes: novaReserva.notes.trim() || null,
        // Impressora: o detalhamento do tempo ocupado e onde a peça fica; os demais equipamentos só têm a duração.
        time: usaMaterial && tempoOcupado ? tempoOcupado : null,
        pickupLocation: usaMaterial ? novaReserva.pickup_location.trim() || null : null,
      };
      let semLigacao = false;
      if (reservaEmEdicao) {
        await updateBooking(reservaEmEdicao.id, bookingParams);
        if (novaReserva.titulo.trim() !== (reservaEmEdicao.print_title ?? "")) await setBookingPrintTitle(reservaEmEdicao.id, novaReserva.titulo.trim() || null);
      } else if (arquivo && todasAsMesas && arquivo.plates.length > 1) {
        // Uma reserva por mesa, uma depois da outra na mesma máquina. Confere tudo antes de criar a primeira.
        const planos = arquivo.plates.map((plate) => {
          const tempo = {
            print: plate.printMinutes,
            setup: campoDeMinutos(novaReserva.preparo, PREPARO_PADRAO_MINUTOS),
            buffer: campoDeMinutos(novaReserva.folga, sugerirFolga(plate.printMinutes)),
            cooldown: campoDeMinutos(novaReserva.resfriamento, materialEscolhido?.cooldown_minutes ?? 0),
          };
          return { plate, tempo, total: calcularTempoOcupado(tempo) };
        });
        const longa = planos.find((plano) => plano.total === null);
        if (longa) {
          setErro(t("file.errPlate", { n: longa.plate.index }));
          return;
        }
        let comeco = bookingParams.startsAt;
        let feitas = 0;
        try {
          for (const plano of planos) {
            const criada = await createBooking({ ...bookingParams, startsAt: comeco, durationMinutes: plano.total!, time: plano.tempo });
            feitas += 1;
            if (tarefaLigada) await setBookingTask(criada.id, tarefaLigada.taskId).catch(() => {
              semLigacao = true;
            });
            await setBookingFileInfo(criada.id, toBookingFileInfo(arquivo, plano.plate)).catch(() => undefined);
            const tituloMesa = novaReserva.titulo.trim() && !novaReserva.tituloAuto ? novaReserva.titulo.trim() : suggestPrintTitle(arquivo, plano.plate);
            if (tituloMesa) await setBookingPrintTitle(criada.id, tituloMesa).catch(() => undefined);
            comeco = criada.ends_at;
          }
        } catch (error) {
          setDataAgenda(novaReserva.reservation_date);
          await carregarDados();
          fecharModal();
          setErro(`${t("file.partial", { done: feitas, total: planos.length })} ${getMensagemErroReserva(error)}`);
          return;
        }
      } else {
        const criada = await createBooking(bookingParams);
        if (novaReserva.titulo.trim()) await setBookingPrintTitle(criada.id, novaReserva.titulo.trim()).catch(() => undefined);
        if (tarefaLigada) {
          await setBookingTask(criada.id, tarefaLigada.taskId).catch(() => {
            semLigacao = true;
          });
        }
        if (arquivo) {
          const plate = arquivo.plates.find((item) => item.index === mesa);
          if (plate) await setBookingFileInfo(criada.id, toBookingFileInfo(arquivo, plate)).catch(() => undefined);
        }
        if (refazendo) {
          // A reserva já existe: se a ligação falhar, não dá para pedir que a pessoa salve de novo.
          await linkBookingRetry(criada.id, refazendo).catch(() => {
            semLigacao = true;
          });
        }
      }
      setDataAgenda(novaReserva.reservation_date);
      await carregarDados();
      const voltarPara = tarefaLigada && !semLigacao ? tarefaLigada.volta : null;
      fecharModal();
      if (semLigacao) setErro(t("failure.retryNotLinked"));
      if (voltarPara) navigate(voltarPara);
    } catch (error) {
      setErro(getMensagemErroReserva(error));
    } finally {
      setSalvando(false);
    }
  }

  function mostrarData(data: string) {
    limparReservaDestacada();
    setReservaSelecionadaId(null);
    setDataAgenda(data);
  }

  async function alterarStatus(reserva: EquipmentBooking, status: BookingStatus) {
    if (status === "cancelled") {
      setReservaParaCancelar(reserva);
      return;
    }
    if (status === "rejected") {
      setMotivoRejeicao("");
      setReservaParaRejeitar(reserva);
      return;
    }
    if (status === "failed") {
      setFalha({ reserva, motivo: null, observacao: "", chamadoAberto: false });
      return;
    }
    if (status === "completed" && reserva.spool_id) {
      setQuantidadeUso(reserva.consumed_amount ? String(reserva.consumed_amount) : "");
      setUsoPendente({ reserva, status });
      return;
    }
    try {
      setSalvando(true);
      setErro("");
      await setBookingStatus(reserva.id, status);
      await carregarDados();
    } catch (error) {
      setErro(getMensagemErroReserva(error));
    } finally {
      setSalvando(false);
    }
  }

  // "Está livre" / "Retirei a peça": a anterior fecha com o resultado por informar e esta reserva começa.
  async function liberarMaquina(reserva: EquipmentBooking, tipo: "free" | "picked_up") {
    try {
      setSalvando(true);
      setErro("");
      await releaseMachine(reserva.id, tipo);
      await carregarDados();
    } catch (error) {
      setErro(getMensagemErroReserva(error));
    } finally {
      setSalvando(false);
    }
  }

  // Conclui e, se informado, abate do rolo o que a impressão usou.
  async function confirmarUso(informar: boolean) {
    if (!usoPendente) return;
    const { reserva, status } = usoPendente;
    const quantidade = informar ? parseAmount(quantidadeUso) : null;
    if (informar && quantidade === null) {
      setErro(t("bookings.errAmount"));
      return;
    }
    try {
      setSalvando(true);
      setErro("");
      await setBookingStatus(reserva.id, status);
      if (quantidade !== null) await recordBookingUsage(reserva.id, quantidade);
      setUsoPendente(null);
      await carregarDados();
    } catch (error) {
      setErro(getMensagemErroReserva(error));
    } finally {
      setSalvando(false);
    }
  }

  async function cancelarReserva(reservaId: string) {
    try {
      setSalvando(true);
      await cancelBooking(reservaId);
      setBookings((atuais) => atuais.map((item) => (item.id === reservaId ? { ...item, status: "cancelled" } : item)));
      await carregarDados();
      setReservaParaCancelar(null);
    } catch (error) {
      setErro(getMensagemErroReserva(error));
      setReservaParaCancelar(null);
    } finally {
      setSalvando(false);
    }
  }

  async function rejeitarReserva(reservaId: string, motivo: string) {
    try {
      setSalvando(true);
      await rejectBooking(reservaId, motivo.trim() || null);
      await carregarDados();
      setReservaParaRejeitar(null);
    } catch (error) {
      setErro(getMensagemErroReserva(error));
      setReservaParaRejeitar(null);
    } finally {
      setSalvando(false);
    }
  }

  // Projetos em aberto que a pessoa vê (a RLS já limita aos seus, exceto coordenador) e, ao editar,
  // o projeto atual da reserva, mesmo que já tenha sido concluído.
  const projetosDisponiveis = projects
    .filter((projeto) => isProjectOpen(projeto.status) || projeto.id === reservaEmEdicao?.project_id)
    .sort((a, b) => a.name.localeCompare(b.name, getLocale()));

  const opcoesDeEquipamento = modalAberto ? impressorasAtivas.map(getOpcaoDeEquipamento) : [];
  // Com um arquivo fatiado lido, as máquinas cujo modelo combina com o dele vêm primeiro e ficam marcadas.
  const opcoesDoFormulario = opcoesDeEquipamento
    .filter((opcao) => !tipoDoFormulario || opcao.equipment.type_id === tipoDoFormulario)
    .map((opcao) => (arquivo && equipmentUsesMaterial(opcao.equipment) && matchesPrinterModel(opcao.equipment, arquivo.printerModel) ? { ...opcao, hint: t("file.compatible") } : opcao))
    .sort((a, b) => Number(Boolean(b.hint)) - Number(Boolean(a.hint)));
  const equipamentoComProblema = opcoesDeEquipamento.find((opcao) => opcao.equipment.id === novaReserva.equipment_id && !opcao.selectable);

  const formularioReservaCompleto =
    !equipamentoComProblema &&
    novaReserva.project_id.length > 0 &&
    (!usaMaterial || novaReserva.material_id.length > 0) &&
    novaReserva.reservation_date.length > 0 &&
    novaReserva.starts_at.length > 0 &&
    novaReserva.equipment_id.length > 0 &&
    Boolean(duracaoMinutos) &&
    horarioSelecionadoValido();

  const podeConduzir = (reserva: EquipmentBooking) => isCoordinator || currentProfile?.id === reserva.profile_id;
  // Se a reserva estendida (ao menos 30 min) pediria aprovação, só a coordenação estende.
  const podeEstender = (reserva: EquipmentBooking) => {
    const imprime = Boolean(equipmentList.find((item) => item.id === reserva.equipment_id)?.type?.uses_material);
    return isCoordinator || (podeConduzir(reserva) && !reservaExigeAprovacao(currentProfile, imprime, reserva.estimated_duration_minutes + 30));
  };
  const reservasRefeitas = new Set(bookings.filter((reserva) => reserva.retry_of && reservaApareceNaAgenda(reserva)).map((reserva) => reserva.retry_of!));

  const agora = new Date();
  const reservasAguardando = bookings.filter((reserva) => isAwaitingCompletion(reserva, agora));
  const reservasEsperandoMaquina = getReservasEsperandoMaquina(bookings, agora);
  const resultadosPorInformar = getResultadosPorInformar(bookings, currentProfile?.id);

  // Arquivo fatiado: as mesas que viram reserva, avisos e máquinas cujo modelo combina com o do arquivo.
  const mesasDoArquivo = arquivo ? (todasAsMesas ? arquivo.plates : arquivo.plates.filter((item) => item.index === mesa)) : [];
  const avisosDoArquivo: string[] = [];
  if (arquivo) {
    if (equipamentoEscolhido && arquivo.printerModel && !matchesPrinterModel(equipamentoEscolhido, arquivo.printerModel)) {
      avisosDoArquivo.push(t("file.warnMachine", { model: arquivo.printerModel }));
    }
    if (mesasDoArquivo.some((item) => item.printMinutes > IMPRESSAO_MAXIMA_MINUTOS)) avisosDoArquivo.push(t("file.warnTooLong"));
    // A máquina já está escolhida e o material do arquivo não foi achado entre os cadastrados para ela.
    const tipoDoArquivo = mesasDoArquivo[0]?.filaments[0]?.type;
    if (equipamentoEscolhido && equipmentUsesMaterial(equipamentoEscolhido) && tipoDoArquivo && !novaReserva.material_id) {
      avisosDoArquivo.push(t("file.warnMaterial", { type: tipoDoArquivo }));
    }
    const roloEscolhido = rolosDisponiveis.find((item) => item.id === novaReserva.spool_id);
    const pesoTotal = mesasDoArquivo.reduce((soma, item) => soma + (item.weightGrams ?? 0), 0);
    if (roloEscolhido && pesoTotal > 0 && roloEscolhido.current_amount < pesoTotal) {
      avisosDoArquivo.push(t("file.warnSpool", { left: formatAmount(roloEscolhido.current_amount, roloEscolhido.unit), need: formatAmount(pesoTotal, roloEscolhido.unit) }));
    }
  }
  const inicioDia = criarDataNoFuso(dataAgenda, "00:00", timezone);
  const fimDia = inicioDia ? new Date(inicioDia.getTime() + 24 * 60 * 60 * 1000) : null;
  const caiNoDia = (item: { starts_at: string; ends_at: string }) =>
    Boolean(inicioDia && fimDia) && intervalosSeCruzam(inicioDia!, fimDia!, new Date(item.starts_at), new Date(item.ends_at));
  const segundaDaSemana = somarDias(dataAgenda, -((new Date(`${dataAgenda}T12:00:00Z`).getUTCDay() + 6) % 7));
  const diasDaSemana = Array.from({ length: 7 }, (_, indice) => {
    const date = somarDias(segundaDaSemana, indice);
    return { date, dayStart: criarDataNoFuso(date, "00:00", timezone) };
  }).filter((dia): dia is { date: string; dayStart: Date } => dia.dayStart !== null);
  const naSemana = vistaLinha === "semana" && diasDaSemana.length > 0;
  const inicioSemana = diasDaSemana[0]?.dayStart ?? null;
  const fimSemana = diasDaSemana.length > 0 ? new Date(diasDaSemana[diasDaSemana.length - 1].dayStart.getTime() + 24 * 60 * 60 * 1000) : null;
  // A lista de baixo acompanha a visão: o dia escolhido ou a semana inteira.
  const caiNoPeriodo = (item: { starts_at: string; ends_at: string }) =>
    naSemana && inicioSemana && fimSemana ? intervalosSeCruzam(inicioSemana, fimSemana, new Date(item.starts_at), new Date(item.ends_at)) : caiNoDia(item);
  const reservasDoDia = bookings.filter((reserva) => reservaApareceNaAgenda(reserva) && caiNoDia(reserva));
  const manutencoesDoDia = maintenanceBlocks.filter(caiNoDia);
  const reservasDoPeriodo = bookings.filter((reserva) => reservaApareceNaAgenda(reserva) && caiNoPeriodo(reserva));
  const manutencoesDoPeriodo = maintenanceBlocks.filter(caiNoPeriodo);
  const dedicacoesDoPeriodo = naSemana
    ? dedications.filter((item) => item.starts_on <= (diasDaSemana[diasDaSemana.length - 1]?.date ?? "") && item.ends_on >= (diasDaSemana[0]?.date ?? ""))
    : inicioDia
      ? dedicationsOnDay(dedications, getDataNoFuso(inicioDia, timezone))
      : [];

  // Filtros: tipo e equipamento escondem linhas; o projeto destaca na linha do tempo e filtra as listas.
  const filtros = sanitizeBookingFilters(readBookingFilters(searchParams), equipmentList, projects.map((projeto) => projeto.id));
  const equipamentosVisiveis = filterEquipment(equipmentList, filtros);
  const idsVisiveis = new Set(equipamentosVisiveis.map((item) => item.id));
  const passaNosFiltros = (reserva: EquipmentBooking) => bookingMatchesFilters(reserva, idsVisiveis, filtros);
  const reservasDoDiaFiltradas = reservasDoPeriodo.filter(passaNosFiltros);
  // Manutenção não é de projeto: com um projeto escolhido ela sai da lista (a linha do tempo continua mostrando).
  const manutencoesDaLista = filtros.projectId ? [] : manutencoesDoPeriodo.filter((bloco) => idsVisiveis.has(bloco.equipment_id));
  const opcoesFiltroTipo = [...new Map(equipmentList.filter((item) => item.type).map((item) => [item.type_id, { id: item.type_id, label: localizedName(item.type!) }])).values()].sort((a, b) =>
    a.label.localeCompare(b.label, getLocale()),
  );
  const opcoesFiltroEquipamento = [...equipmentList]
    .sort((a, b) => a.name.localeCompare(b.name, getLocale()))
    .map((item) => ({ id: item.id, label: item.name, typeId: item.type_id }));
  const opcoesFiltroProjeto = [...projects].sort((a, b) => a.name.localeCompare(b.name, getLocale())).map((projeto) => ({ id: projeto.id, label: projeto.name }));
  function mudarFiltros(next: BookingFilters) {
    setReservaSelecionadaId(null);
    setSearchParams(writeBookingFilters(searchParams, next), { replace: true });
  }
  // Só o horário quando começa e termina na data mostrada; senão, com o dia junto.
  const formatarIntervalo = (item: { starts_at: string; ends_at: string }) => {
    // No dia, o horário vem sem data quando é do próprio dia; na semana sempre com a data, menos o fim no mesmo dia do início.
    const diaDeReferencia = (valor: string) => (vistaLinha === "semana" ? getDataNoFuso(new Date(item.starts_at), timezone) : dataAgenda);
    const formatar = (valor: string, referencia: string) =>
      getDataNoFuso(new Date(valor), timezone) === referencia ? formatarHorario(valor, timezone) : formatarDataHora(valor, timezone);
    const inicio = vistaLinha === "semana" ? formatarDataHora(item.starts_at, timezone) : formatar(item.starts_at, dataAgenda);
    return t("bookings.timeRange", { from: inicio, to: formatar(item.ends_at, diaDeReferencia(item.ends_at)) });
  };

  return (
    <div>
      <PageHeader
        title={t("bookings.title")}
        description={t("bookings.subtitle")}
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link className="flex" to="/reservas/minhas">
              <Button fullWidth className="h-full" variant="secondary">
                <CalendarCheck className="mr-2 h-5 w-5" aria-hidden="true" />
                {t("bookings.mine")}
              </Button>
            </Link>
            {isCoordinator ? (
              <Link className="flex" to="/reservas/historico">
                <Button fullWidth className="h-full" variant="secondary">
                  <History className="mr-2 h-5 w-5" aria-hidden="true" />
                  {t("bookings.history")}
                </Button>
              </Link>
            ) : null}
            {canManage(currentProfile) ? (
              <Button fullWidth variant="secondary" onClick={() => { setDedicarEm(""); setDedicarAberto(true); }}>
                <CalendarRange className="mr-2 h-5 w-5" aria-hidden="true" />
                {t("dedication.action")}
              </Button>
            ) : null}
            <Button fullWidth onClick={abrirModal}>
              <Plus className="mr-2 h-5 w-5" aria-hidden="true" />
              {t("bookings.create")}
            </Button>
          </div>
        }
      />

      {erro && !modalAberto ? (
        <p className="mb-5 rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">
          {erro}
        </p>
      ) : null}

      <BookingFiltersBar types={opcoesFiltroTipo} equipment={opcoesFiltroEquipamento} projects={opcoesFiltroProjeto} value={filtros} onChange={mudarFiltros} />

      <MachineQueue
        waiting={reservasEsperandoMaquina}
        canManage={podeConduzir}
        disabled={salvando}
        equipmentName={getNomeImpressora}
        personName={getNomeResponsavel}
        prints={equipamentoImprime}
        formatDateTime={(valor) => formatarDataHora(valor, timezone)}
        onRelease={liberarMaquina}
        onChange={abrirEdicao}
        onDontUse={setReservaParaCancelar}
      />

      <ResultsToReport
        bookings={resultadosPorInformar}
        disabled={salvando}
        equipmentName={getNomeImpressora}
        personName={getNomeResponsavel}
        formatRange={formatarIntervalo}
        onReport={setResultadoParaInformar}
        onSelect={destacarNaLinhaDoTempo}
        selectedId={reservaSelecionadaId}
      />

      <InProgressBookings
        bookings={bookings.filter(passaNosFiltros)}
        now={agora}
        canManage={podeConduzir}
        canExtend={podeEstender}
        onExtend={setReservaParaEstender}
        onDelay={setReservaComAtraso}
        disabled={salvando}
        equipmentName={getNomeImpressora}
        prints={equipamentoImprime}
        selectedId={reservaSelecionadaId}
        onSelect={destacarNaLinhaDoTempo}
        personName={getNomeResponsavel}
        formatDateTime={(valor) => formatarDataHora(valor, timezone)}
        onChangeStatus={alterarStatus}
      />

      {isCoordinator && reservasPendentes.length > 0 ? (
        <section className="mb-5 rounded-lg border border-border bg-surface p-4">
          <h3 className="flex items-center gap-2 text-xl font-bold text-text">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full bg-warning" />
            {t("bookings.pendingApproval", { count: reservasPendentes.length })}
          </h3>
          <div className="mt-3 grid gap-2">
            {reservasPendentes.map((reserva) => (
              <div
                key={reserva.id}
                className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <ProjectName projectId={reserva.project_id} name={reserva.project_name} />
                  <p className="break-words text-base font-bold text-text">
                    {getNomeImpressora(reserva.equipment_id)} · {formatarDataHora(reserva.starts_at, timezone)}
                  </p>
                  <p className="text-sm text-muted">{getNomeResponsavel(reserva.profile_id)}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    className="min-h-11"
                    variant="ghostDanger"
                    disabled={salvando}
                    onClick={() => alterarStatus(reserva, "rejected")}
                  >
                    <X className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("bookings.deny")}
                  </Button>
                  <Button
                    className="min-h-11"
                    variant="secondary"
                    disabled={salvando}
                    onClick={() => alterarStatus(reserva, "approved")}
                  >
                    <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t("bookings.approve")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {equipmentList.length > 0 && inicioDia ? (
        <div className="grid gap-5">
          <Card className="min-w-0 p-4 sm:p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-xl font-bold text-text">{t(vistaLinha === "dia" ? "bookings.timeline" : "bookings.timelineWeek")}</h3>
                <p className="mt-1 text-base text-muted">{t(vistaLinha === "dia" ? "bookings.timelineHint" : "bookings.timelineWeekHint")}</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <Button
                    className="md:min-h-10 md:px-4 md:py-2 md:text-base"
                    variant={vistaLinha === "dia" ? "primary" : "secondary"}
                    onClick={() => {
                      mostrarData(getHojeNoFuso(timezone));
                      setVistaLinha("dia");
                    }}
                  >
                    <CalendarDays aria-hidden="true" className="mr-2 h-5 w-5" />
                    {t("agenda.viewToday")}
                  </Button>
                  <Button
                    className="md:min-h-10 md:px-4 md:py-2 md:text-base"
                    variant={vistaLinha === "semana" ? "primary" : "secondary"}
                    onClick={() => setVistaLinha("semana")}
                  >
                    <CalendarDays aria-hidden="true" className="mr-2 h-5 w-5" />
                    {t("agenda.viewWeek")}
                  </Button>
                </div>
              </div>
              <div className="min-w-0">
                <label className="sr-only" htmlFor="data-agenda">
                  {t("bookings.date")}
                </label>
                <div className="flex items-center gap-1">
                  {/* "Hoje" fica antes das setas para elas não saírem do lugar quando ele aparece. */}
                  {dataAgenda !== getHojeNoFuso(timezone) ? (
                    <button type="button" className="min-h-11 shrink-0 rounded-lg px-2 text-base font-semibold text-primary transition hover:bg-primary-soft" onClick={() => mostrarData(getHojeNoFuso(timezone))}>
                      {t("bookings.today")}
                    </button>
                  ) : null}
                  {/* Na visão da semana as setas andam uma semana. */}
                  <button type="button" className={setaDataClassName} aria-label={t("bookings.previousDay")} title={t("bookings.previousDay")} onClick={() => mostrarData(somarDias(dataAgenda, vistaLinha === "semana" ? -7 : -1))}>
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <input
                    id="data-agenda"
                    className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base font-normal text-text outline-none transition focus:border-primary sm:w-44 sm:flex-none"
                    type="date"
                    value={dataAgenda}
                    // Campo apagado: mantém a data atual, senão a tela ficaria sem o que mostrar.
                    onChange={(event) => event.target.value && mostrarData(event.target.value)}
                  />
                  <button type="button" className={setaDataClassName} aria-label={t("bookings.nextDay")} title={t("bookings.nextDay")} onClick={() => mostrarData(somarDias(dataAgenda, vistaLinha === "semana" ? 7 : 1))}>
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            {vistaLinha === "semana" ? (
              <WeekTimeline
                days={diasDaSemana}
                today={getHojeNoFuso(timezone)}
                equipment={equipamentosVisiveis}
                focusProjectId={filtros.projectId || undefined}
                bookings={bookings}
                maintenance={maintenanceBlocks}
                dedications={dedications}
                selectedId={reservaSelecionadaId ?? reservaDestacadaId}
                personName={getNomeResponsavel}
                formatRange={formatarIntervalo}
                onSelectBooking={selecionarReserva}
                onSelectDay={(date) => {
                  mostrarData(date);
                  setVistaLinha("dia");
                }}
              />
            ) : (
            <DayTimeline
              dayStart={inicioDia}
              day={getDataNoFuso(inicioDia, timezone)}
              dedications={dedications}
              now={agora}
              equipment={equipamentosVisiveis}
              focusProjectId={filtros.projectId || undefined}
              bookings={reservasDoDia}
              awaiting={reservasAguardando}
              maintenance={manutencoesDoDia}
              periods={schedulePeriods}
              selectedId={reservaSelecionadaId ?? reservaDestacadaId}
              personName={getNomeResponsavel}
              formatRange={formatarIntervalo}
              onSelectBooking={selecionarReserva}
              onSelectFree={reservarNoHorario}
            />
            )}
          </Card>

          <DayBookingsList
            bookings={reservasDoDiaFiltradas}
            maintenance={manutencoesDaLista}
            onRemoveDedication={setDedicacaoParaRemover}
            onEditMaintenance={isCoordinator ? setManutencaoEmEdicao : undefined}
            onRemoveMaintenance={isCoordinator ? setManutencaoParaRemover : undefined}
            onManageDedication={canManage(currentProfile) ? (equipmentId) => { setDedicarEm(equipmentId); setDedicarAberto(true); } : undefined}
            dedications={filtros.projectId ? [] : dedicacoesDoPeriodo.filter((item) => idsVisiveis.has(item.equipment_id))}
            weekly={naSemana}
            now={agora}
            currentProfileId={currentProfile?.id}
            isCoordinator={isCoordinator}
            disabled={salvando}
            selectedId={reservaSelecionadaId ?? reservaDestacadaId}
            equipmentName={getNomeImpressora}
            prints={equipamentoImprime}
            personName={getNomeResponsavel}
            formatRange={formatarIntervalo}
            onEdit={abrirEdicao}
            onCancel={setReservaParaCancelar}
            onChangeStatus={alterarStatus}
            retriedIds={reservasRefeitas}
            onRetry={(reserva) => refazerReserva(reserva, false)}
            onRepeat={(reserva) => refazerReserva(reserva, false, false)}
          />
        </div>
      ) : (
        <Card>
          <div className="flex items-center gap-3 text-muted">
            <Clock className="h-6 w-6" aria-hidden="true" />
            <p className="text-lg font-semibold">
              {t("bookings.noEquipmentForSchedule")}
            </p>
          </div>
        </Card>
      )}

      {manutencaoEmEdicao ? (
        <EditMaintenanceBlockModal
          block={manutencaoEmEdicao}
          equipmentName={getNomeImpressora(manutencaoEmEdicao.equipment_id)}
          timezone={timezone}
          onClose={() => setManutencaoEmEdicao(null)}
          onSaved={async () => {
            await carregarDados();
            setManutencaoEmEdicao(null);
          }}
        />
      ) : null}

      {manutencaoParaRemover ? (
        <ConfirmDialog
          title={t("maintenanceBlock.removeTitle")}
          confirmLabel={t("maintenanceBlock.remove")}
          busy={salvando}
          onCancel={() => setManutencaoParaRemover(null)}
          onConfirm={async () => {
            setSalvando(true);
            try {
              await deleteMaintenanceBlock(manutencaoParaRemover.id);
              await carregarDados();
              setManutencaoParaRemover(null);
            } catch (error) {
              setErro(getMensagemErroReserva(error));
              setManutencaoParaRemover(null);
            } finally {
              setSalvando(false);
            }
          }}
        >
          {t("maintenanceBlock.removeText", { reason: manutencaoParaRemover.reason, equipment: getNomeImpressora(manutencaoParaRemover.equipment_id) })}
        </ConfirmDialog>
      ) : null}

      {dedicacaoParaRemover ? (
        <ConfirmDialog
          title={t("dedication.removeTitle")}
          confirmLabel={t("dedication.remove")}
          busy={salvando}
          onCancel={() => setDedicacaoParaRemover(null)}
          onConfirm={async () => {
            setSalvando(true);
            try {
              await deleteDedication(dedicacaoParaRemover.id);
              setDedications(await listDedications());
              setDedicacaoParaRemover(null);
            } catch {
              setErro(t("dedication.error"));
            } finally {
              setSalvando(false);
            }
          }}
        >
          {t("dedication.removeText", { project: dedicacaoParaRemover.project_name, equipment: getNomeImpressora(dedicacaoParaRemover.equipment_id) })}
        </ConfirmDialog>
      ) : null}

      {dedicarAberto ? (
        <DedicationModal
          equipmentId={dedicarEm || undefined}
          equipmentName={equipmentList.find((item) => item.id === dedicarEm)?.name}
          choices={equipmentList.filter((item) => item.type?.uses_material).map((item) => ({ id: item.id, name: item.name }))}
          dedications={dedications}
          today={hoje}
          onChanged={async () => setDedications(await listDedications())}
          onClose={() => setDedicarAberto(false)}
        />
      ) : null}

      {modalAberto ? (
        <Modal sheet title={reservaEmEdicao ? t("bookings.edit") : t("bookings.create")} onClose={fecharModal}>
          <form className="grid gap-6" onSubmit={salvarReserva}>
            <div className="grid items-start gap-4">
              <label className="grid gap-1.5 text-base font-semibold text-text">
                {t("bookings.project")}
                <select
                  className={campoClassName}
                  required
                  disabled={Boolean(tarefaLigada)}
                  value={novaReserva.project_id}
                  onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, project_id: event.target.value, spool_id: "" }))}
                >
                  <option value="" disabled>
                    {projetosDisponiveis.length > 0 ? t("bookings.select") : t("bookings.noProjectAvailable")}
                  </option>
                  {projetosDisponiveis.map((projeto) => (
                    <option key={projeto.id} value={projeto.id}>
                      {projeto.name}
                    </option>
                  ))}
                </select>
                {tarefaLigada ? <span className="text-sm font-normal text-muted">{t("linked.linkedNote")}</span> : null}
                {projetosDisponiveis.length === 0 ? (
                  <span className="text-sm font-normal text-muted">{t("bookings.noProjectHint")}</span>
                ) : null}
              </label>
            </div>

            {usaMaterial || !modoDefinido || modoImpressao || novaReserva.titulo ? (
              <Field label={t("bookings.printTitle")} hint={t("bookings.printTitleHint")}>
                <Input
                  maxLength={120}
                  value={novaReserva.titulo}
                  placeholder={t("bookings.printTitlePlaceholder")}
                  onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, titulo: event.target.value, tituloAuto: false }))}
                />
              </Field>
            ) : null}

            {!reservaEmEdicao && (!modoDefinido || modoImpressao) ? (
              <SlicedFilePicker
                project={arquivo}
                plateIndex={mesa}
                allPlates={todasAsMesas}
                warnings={avisosDoArquivo}
                preparoMinutos={campoDeMinutos(novaReserva.preparo, PREPARO_PADRAO_MINUTOS)}
                onLoaded={(projeto) => {
                  setArquivo(projeto);
                  setTodasAsMesas(false);
                  // Arquivo fatiado é de impressora: o formulário passa para esse tipo se nenhuma máquina foi escolhida.
                  const tipoImpressora = equipmentList.find((item) => equipmentUsesMaterial(item) && item.status === "active")?.type_id;
                  if (tipoImpressora && !equipamentoEscolhido) setTipoDoFormulario(tipoImpressora);
                  aplicarMesa(projeto, projeto.plates[0].index);
                  // Só uma impressora combina com o arquivo (e nenhuma foi escolhida): ela já vem marcada, com o material do arquivo.
                  if (!equipamentoEscolhido) {
                    const combinam = equipmentList.filter((item) => item.status === "active" && equipmentUsesMaterial(item) && matchesPrinterModel(item, projeto.printerModel));
                    if (combinam.length === 1) selecionarImpressora(combinam[0], projeto, projeto.plates[0].index);
                  }
                }}
                onClear={() => {
                  setArquivo(null);
                  setTodasAsMesas(false);
                }}
                onPlate={(indice) => arquivo && aplicarMesa(arquivo, indice)}
                onAllPlates={setTodasAsMesas}
              />
            ) : null}

            <fieldset className="grid min-w-0 gap-2">
              <legend className="mb-2 text-base font-semibold text-text">{t("bookings.equipment")}</legend>
              {impressorasAtivas.length === 0 ? (
                <p className="text-base text-muted">{t("bookings.registerEquipmentFirst")}</p>
              ) : (
                <>
                  {inicioSelecionado ? null : <p className="text-sm text-muted">{t("bookings.pickTimeFirst")}</p>}
                  {opcoesFiltroTipo.length > 1 ? (
                    <div role="group" aria-label={t("bookingFilter.type")} className="flex flex-wrap gap-2">
                      {[{ id: "", label: t("bookingFilter.allTypes") }, ...opcoesFiltroTipo].map((opcao) => (
                        <button
                          key={opcao.id}
                          type="button"
                          aria-pressed={tipoDoFormulario === opcao.id}
                          className={[
                            "min-h-11 rounded-lg border px-4 text-base font-semibold transition",
                            tipoDoFormulario === opcao.id ? "border-primary bg-primary-soft text-primary-dark" : "border-border bg-surface text-muted hover:border-primary hover:text-primary",
                          ].join(" ")}
                          onClick={() => escolherTipoDoFormulario(opcao.id)}
                        >
                          {opcao.label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <BookingEquipmentPicker
                    options={opcoesDoFormulario}
                    selectedId={novaReserva.equipment_id}
                    onSelect={selecionarImpressora}
                  />
                </>
              )}
            </fieldset>

            {equipamentoEscolhido && usaMaterial ? (
              <div className="grid items-start gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-base font-semibold text-text">
                {t("bookings.material")}
                <select
                  className={campoClassName}
                  required
                  value={novaReserva.material_id}
                  onChange={(event) => {
                    setErro("");
                    setNovaReserva((reserva) => ({ ...reserva, material_id: event.target.value, spool_id: "", resfriamento: null }));
                  }}
                >
                  <option value="" disabled>
                    {t("bookings.select")}
                  </option>
                  {materiaisDoEquipamento.map((material) => (
                    <option key={material.id} value={material.id}>
                      {material.name}
                    </option>
                  ))}
                </select>
                {materiaisDoEquipamento.length === 0 ? (
                  <span className="text-sm font-normal text-muted">{t("bookings.noMaterialForEquipment")}</span>
                ) : null}
              </label>

              {/* Desligado até haver projeto e material, para não parecer que a opção sumiu. */}
              {(
                <label className="grid gap-1.5 text-base font-semibold text-text">
                  {t("bookings.spool")}
                  <select
                    className={[campoClassName, "disabled:cursor-not-allowed disabled:text-muted"].join(" ")}
                    disabled={!novaReserva.material_id || !novaReserva.project_id}
                    value={novaReserva.spool_id}
                    onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, spool_id: event.target.value }))}
                  >
                    <option value="">{t("bookings.noSpool")}</option>
                    {rolosDisponiveis.map((rolo) => (
                      <option key={rolo.id} value={rolo.id}>
                        {getSpoolLabel(rolo)}
                        {rolo.project_id ? t("bookings.ofProject") : t("bookings.generalStock")}
                      </option>
                    ))}
                  </select>
                  {!novaReserva.material_id || !novaReserva.project_id ? (
                    <span className="text-sm font-normal text-muted">{t("bookings.spoolNeedsChoice")}</span>
                  ) : rolosDisponiveis.length === 0 ? (
                    <span className="text-sm font-normal text-muted">{t("bookings.noSpoolsHint")}</span>
                  ) : null}
                </label>
              )}
              </div>
            ) : null}

            <div className="grid gap-2">
              <div className={["grid items-start gap-4", modoImpressao ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]" : "sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.7fr)]"].join(" ")}>
                <label className="grid gap-1.5 text-base font-semibold text-text">
                  {t("bookings.date")}
                  <input
                    className={campoClassName}
                    required
                    type="date"
                    value={novaReserva.reservation_date}
                    onChange={(event) => {
                      const proximaData = event.target.value;
                      setErro("");
                      setNovaReserva((reserva) => ({
                        ...reserva,
                        reservation_date: proximaData,
                        // "Agora" só existe hoje.
                        starts_at: reserva.starts_at === INICIO_AGORA && proximaData !== hoje ? "" : reserva.starts_at,
                      }));
                    }}
                  />
                </label>

                <div className="grid gap-1.5 text-base font-semibold text-text">
                  <label htmlFor="reserva-inicio">{t("bookings.start")}</label>
                  <div className="flex gap-2">
                    {/* Campo de hora do próprio aparelho: relógio no celular e no tablet, digitação no computador. */}
                    <input
                      id="reserva-inicio"
                      className={campoClassName}
                      required
                      type="time"
                      value={comecaAgora ? getHorarioNoFuso(getInicioAgora(new Date()), timezone) : novaReserva.starts_at}
                      onChange={(event) => {
                        setErro("");
                        setNovaReserva((reserva) => ({ ...reserva, starts_at: event.target.value }));
                      }}
                    />
                    {novaReserva.reservation_date === hoje ? (
                      <button
                        type="button"
                        aria-pressed={comecaAgora}
                        className={[
                          "min-h-11 shrink-0 rounded-lg border px-4 text-base font-semibold transition",
                          comecaAgora ? "border-primary bg-primary-soft text-primary-dark" : "border-border bg-surface text-muted hover:border-primary hover:text-primary",
                        ].join(" ")}
                        onClick={() => {
                          setErro("");
                          setNovaReserva((reserva) => ({ ...reserva, starts_at: INICIO_AGORA }));
                        }}
                      >
                        {t("bookings.now")}
                      </button>
                    ) : null}
                  </div>
                </div>

                {!modoDefinido || modoImpressao ? null : !novaReserva.multi_day ? (
                  <label className="grid gap-1.5 text-base font-semibold text-text">
                    {t("bookings.durationHours")}
                    <input
                      className={campoClassName}
                      inputMode="decimal"
                      min="0.5"
                      max="24"
                      step="0.5"
                      type="number"
                      placeholder={t("bookings.durationPlaceholder")}
                      required
                      value={novaReserva.duration_hours}
                      onChange={(event) => {
                        setErro("");
                        setNovaReserva((reserva) => ({ ...reserva, duration_hours: event.target.value }));
                      }}
                    />
                  </label>
                ) : null}
              </div>

              {modoImpressao ? (
                <fieldset className="grid min-w-0 gap-1.5 text-base font-semibold text-text">
                  <legend className="mb-1.5">{t("bookings.printTime")}</legend>
                  <div className="flex items-center gap-1.5">
                    <input
                      aria-label={t("bookings.printHours")}
                      className={[campoClassName, "!w-24 flex-none text-center"].join(" ")}
                      inputMode="numeric"
                      min="0"
                      max={IMPRESSAO_MAXIMA_MINUTOS / 60}
                      type="number"
                      placeholder="0"
                      value={novaReserva.print_hours}
                      onChange={(event) => {
                        setErro("");
                        setNovaReserva((reserva) => ({ ...reserva, print_hours: event.target.value }));
                      }}
                    />
                    <span className="text-sm font-normal text-muted">h</span>
                    <input
                      aria-label={t("bookings.printMinutes")}
                      className={[campoClassName, "!w-24 flex-none text-center"].join(" ")}
                      inputMode="numeric"
                      min="0"
                      max="59"
                      type="number"
                      placeholder="0"
                      value={novaReserva.print_minutes}
                      onChange={(event) => {
                        setErro("");
                        setNovaReserva((reserva) => ({ ...reserva, print_minutes: event.target.value }));
                      }}
                    />
                    <span className="text-sm font-normal text-muted">min</span>
                  </div>
                </fieldset>
              ) : null}

              {!modoDefinido ? (
                <p className="text-sm text-muted">{t("bookings.pickEquipmentFirst")}</p>
              ) : null}

              {modoDefinido && !modoImpressao ? (
                <div className="grid gap-2">
                  <label className="flex min-h-11 items-center gap-2 text-base font-semibold text-text">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={novaReserva.multi_day}
                      onChange={(event) => {
                        setErro("");
                        setNovaReserva((reserva) => ({ ...reserva, multi_day: event.target.checked }));
                      }}
                    />
                    {t("bookings.multiDay")}
                  </label>
                  {novaReserva.multi_day ? (
                    <div className="grid items-start gap-4 sm:grid-cols-2">
                      <label className="grid gap-1.5 text-base font-semibold text-text">
                        {t("bookings.returnDate")}
                        <input
                          className={campoClassName}
                          required
                          type="date"
                          value={novaReserva.return_date}
                          onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, return_date: event.target.value }))}
                        />
                      </label>
                      <label className="grid gap-1.5 text-base font-semibold text-text">
                        {t("bookings.returnTime")}
                        <input
                          className={campoClassName}
                          required
                          type="time"
                          value={novaReserva.return_time}
                          onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, return_time: event.target.value }))}
                        />
                      </label>
                      <p className={["text-sm sm:col-span-2", novaReserva.return_date && novaReserva.return_time && !duracaoMinutos ? "font-semibold text-danger" : "text-muted"].join(" ")}>
                        {novaReserva.return_date && novaReserva.return_time && !duracaoMinutos && inicioSelecionado ? t("bookings.multiDayInvalid") : t("bookings.multiDayHint")}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {inicioSelecionado && !fimSelecionado && !horarioSelecionadoValido() ? (
                <p className="text-sm font-semibold text-danger">{t("bookings.errPastBooking")}</p>
              ) : null}
              {inicioSelecionado && fimSelecionado ? (
                <p className={["text-sm font-semibold", horarioSelecionadoValido() ? "text-muted" : "text-danger"].join(" ")}>
                  {t("bookings.window")}{" "}
                  {t("bookings.timeRange", { from: formatarDataHora(inicioSelecionado.toISOString(), timezone), to: formatarDataHora(fimSelecionado.toISOString(), timezone) })}
                  {horarioSelecionadoValido() ? "" : t("bookings.windowPast")}
                </p>
              ) : null}
              {duracaoMinutos && reservaExigeAprovacao(currentProfile, modoImpressao, duracaoMinutos) ? (
                <p className="text-sm font-semibold text-warning-dark">{t("bookings.needsApproval")}</p>
              ) : null}

              {modoImpressao ? (
                <OccupiedTimeFields
                  tempo={tempoOcupado}
                  total={ocupacaoDaImpressora}
                  printInvalid={impressaoMinutos === null && (novaReserva.print_hours.trim() !== "" || novaReserva.print_minutes.trim() !== "")}
                  values={textosDeAjuste}
                  adjusted={novaReserva.preparo !== null || novaReserva.folga !== null || novaReserva.resfriamento !== null}
                  onChange={(campo, valor) => {
                    setErro("");
                    setNovaReserva((reserva) => ({ ...reserva, [campo]: valor }));
                  }}
                  onReset={() => setNovaReserva((reserva) => ({ ...reserva, preparo: null, folga: null, resfriamento: null }))}
                />
              ) : null}
            </div>

            {modoImpressao ? (
              <label className="grid gap-1.5 text-base font-semibold text-text">
                {t("bookings.pickupLocation")}
                <input
                  className={campoClassName}
                  maxLength={200}
                  placeholder={t("bookings.pickupPlaceholder")}
                  value={novaReserva.pickup_location}
                  onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, pickup_location: event.target.value }))}
                />
              </label>
            ) : null}

            <label className="grid gap-1.5 text-base font-semibold text-text">
              {t("bookings.notes")}
              <textarea
                className="min-h-20 rounded-lg border border-border bg-background px-3 py-2 text-base font-normal text-text outline-none transition focus:border-primary"
                rows={2}
                value={novaReserva.notes}
                onChange={(event) => setNovaReserva((reserva) => ({ ...reserva, notes: event.target.value }))}
                placeholder={t("bookings.notesPlaceholder")}
              />
            </label>

            {/* Botões sempre à vista, mesmo com a lista de equipamentos longa. */}
            <div className="sticky -bottom-5 -mx-5 -mb-5 grid gap-3 border-t border-border bg-surface px-5 py-4 sm:-bottom-8 sm:-mx-9 sm:-mb-8 sm:px-9">
              {erro ? (
                <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
              ) : equipamentoComProblema ? (
                <p role="status" className="text-sm font-semibold text-danger">
                  {t("bookings.equipmentProblem", { equipment: equipamentoComProblema.equipment.name, reason: equipamentoComProblema.state?.label ?? "" })}
                </p>
              ) : null}
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={fecharModal}>
                  {t("common.cancel")}
                </Button>
                <div className="grid flex-1 sm:flex-none">
                  <Button type="submit" variant="success" disabled={!formularioReservaCompleto || salvando}>
                    {salvando ? t("common.saving") : reservaEmEdicao ? t("bookings.update") : t("bookings.saveBooking")}
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </Modal>
      ) : null}

      {reservaParaCancelar ? (
        <Modal
          title={t("bookings.cancelTitle")}
          description={t("bookings.cancelConfirm", { name: reservaParaCancelar.project_name })}
          onClose={() => setReservaParaCancelar(null)}
        >
          <div className="flex flex-col-reverse items-center justify-end gap-3 sm:flex-row">
            <Button variant="ghost" onClick={() => setReservaParaCancelar(null)}>
              {t("common.back")}
            </Button>
            <Button
              variant="danger"
              disabled={salvando}
              onClick={() => cancelarReserva(reservaParaCancelar.id)}
            >
              {t("bookings.cancel")}
            </Button>
          </div>
        </Modal>
      ) : null}

      {reservaParaRejeitar ? (
        <Modal
          title={t("bookings.rejectTitle")}
          description={t("bookings.rejectConfirm", { name: reservaParaRejeitar.project_name })}
          onClose={() => setReservaParaRejeitar(null)}
        >
          <Field label={t("bookings.rejectReason")}>
            <Input
              value={motivoRejeicao}
              onChange={(event) => setMotivoRejeicao(event.target.value)}
              placeholder={t("bookings.rejectReasonPlaceholder")}
            />
          </Field>
          {erro ? <Alert className="mt-3">{erro}</Alert> : null}
          <div className="mt-6 flex flex-col-reverse items-center justify-end gap-3 sm:flex-row">
            <Button variant="ghost" onClick={() => setReservaParaRejeitar(null)}>
              {t("common.back")}
            </Button>
            <Button
              variant="danger"
              disabled={salvando}
              onClick={() => rejeitarReserva(reservaParaRejeitar.id, motivoRejeicao)}
            >
              {t("bookings.rejectAction")}
            </Button>
          </div>
        </Modal>
      ) : null}

      {falha && !chamadosParaFalha ? (
        <FailureModal
          booking={falha.reserva}
          spool={spools.find((item) => item.id === falha.reserva.spool_id) ?? null}
          registered={falha.motivo}
          ticketOpened={falha.chamadoAberto}
          prints={equipamentoImprime(falha.reserva.equipment_id)}
          canRetry={falha.reserva.profile_id === currentProfile?.id}
          onRegistered={async (motivo, observacao) => {
            await carregarDados();
            setFalha({ ...falha, motivo, observacao });
          }}
          onRetry={(trocarMaquina) => refazerReserva(falha.reserva, trocarMaquina)}
          onOpenTicket={abrirChamadoDaFalha}
          onClose={() => {
            setFalha(null);
            // A falha pode ter sido gravada sem o abatimento do material.
            carregarDados().catch((error) => setErro(getMensagemErroReserva(error)));
          }}
        />
      ) : null}

      {falha && chamadosParaFalha ? (
        <ReportProblemModal
          equipment={getEquipamento(falha.reserva.equipment_id) ?? null}
          equipmentList={equipmentList}
          countOpen={(equipmentId) => countOpenRequests(chamadosParaFalha, equipmentId)}
          initialDescription={[t(equipamentoImprime(falha.reserva.equipment_id) ? "failure.ticketDescription" : "failure.ticketDescriptionOther", { project: falha.reserva.project_name }), falha.observacao].filter(Boolean).join(" ")}
          onClose={() => setChamadosParaFalha(null)}
          onDone={async () => {
            await carregarDados();
            setChamadosParaFalha(null);
            setFalha({ ...falha, chamadoAberto: true });
          }}
        />
      ) : null}

      {reservaParaEstender ? (
        <ExtendBookingModal
          booking={reservaParaEstender}
          bookings={bookings}
          maintenance={maintenanceBlocks}
          equipmentName={getNomeImpressora(reservaParaEstender.equipment_id)}
          formatDateTime={(valor) => formatarDataHora(valor, timezone)}
          onDone={async () => {
            await carregarDados();
            setReservaParaEstender(null);
          }}
          onClose={() => setReservaParaEstender(null)}
        />
      ) : null}

      {reservaComAtraso ? (
        <DelayModal
          booking={reservaComAtraso}
          equipmentName={getNomeImpressora(reservaComAtraso.equipment_id)}
          formatDateTime={(valor) => formatarDataHora(valor, timezone)}
          onDone={async () => {
            await carregarDados();
            setReservaComAtraso(null);
          }}
          onClose={() => setReservaComAtraso(null)}
        />
      ) : null}

      {resultadoParaInformar ? (
        <ReleasedResultModal
          booking={resultadoParaInformar}
          equipmentName={getNomeImpressora(resultadoParaInformar.equipment_id)}
          timeRange={formatarIntervalo(resultadoParaInformar)}
          onDone={async () => {
            await carregarDados();
            setResultadoParaInformar(null);
          }}
          onClose={() => setResultadoParaInformar(null)}
        />
      ) : null}

      {usoPendente ? (
        <Modal
          title={t("bookings.completePrint")}
          description={t("bookings.usageHint", { project: usoPendente.reserva.project_name })}
          onClose={() => setUsoPendente(null)}
        >
          <div className="grid gap-4">
            <label className="grid gap-2 text-base font-semibold text-text">
              {t("bookings.amountUsed", { unit: spools.find((item) => item.id === usoPendente.reserva.spool_id)?.unit ?? "g" })}
              <input
                autoFocus
                className="min-h-11 rounded-lg border border-border bg-background px-4 text-base font-normal text-text outline-none transition focus:border-primary"
                inputMode="decimal"
                value={quantidadeUso}
                onChange={(event) => setQuantidadeUso(event.target.value)}
              />
              {(() => {
                const rolo = spools.find((item) => item.id === usoPendente.reserva.spool_id);
                return rolo ? (
                  <span className="text-sm font-normal text-muted">
                    {t("bookings.spoolRemaining", { item: getSpoolLabel(rolo), amount: formatAmount(rolo.current_amount, rolo.unit) })}
                  </span>
                ) : null;
              })()}
            </label>
            {erro ? (
              <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p>
            ) : null}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="secondary" disabled={salvando} onClick={() => confirmarUso(false)}>
                {t("bookings.completeWithout")}
              </Button>
              <Button disabled={salvando} onClick={() => confirmarUso(true)}>
                {salvando ? t("common.saving") : t("bookings.completeAndDeduct")}
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
