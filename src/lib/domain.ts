import { t } from "../i18n";
export type PeriodoId = string;
export type ProfileRole = "coordinator" | "researcher";
export type WorkMode = "onsite" | "remote" | "aula";
export type AcademicAffiliation =
  | "ic"
  | "extension"
  | "intern"
  | "tcc"
  | "masters"
  | "phd"
  | "postdoc"
  | "visitor"
  | "technician"
  | "faculty"
  | "other";
export type FundingAgency =
  | "cnpq"
  | "fapesp"
  | "capes"
  | "sus"
  | "fap"
  | "other";

// SUS não é mais agência: as bolsas do projeto SUS são pagas pela FAP. O valor "sus" fica no tipo só por
// compatibilidade com o enum do banco e com dados antigos.
export const fundingAgencyOptions: Array<{ value: FundingAgency; label: string }> = [
  { value: "cnpq", label: "CNPq" },
  { value: "fapesp", label: "FAPESP" },
  { value: "capes", label: "CAPES" },
  { value: "fap", label: "FAP" },
  { value: "other", label: "Outro" },
];

const legacyAgencyLabels: Partial<Record<FundingAgency, string>> = { sus: "FAP" };

export function getFundingAgencyLabel(
  agency: FundingAgency | null,
  other: string | null = null,
) {
  if (!agency) return null;
  if (agency === "other") return other?.trim() || t("grants.otherAgency");
  return fundingAgencyOptions.find((option) => option.value === agency)?.label ?? legacyAgencyLabels[agency] ?? agency;
}

export type FundingGrant = {
  /** Só existe em bolsa já salva. */
  id?: string;
  agency: FundingAgency;
  agency_other: string | null;
  grant_name: string | null;
  weekly_hours: number | null;
  monthly_value: number | null;
  project_id: string | null;
  /** Projeto ainda não cadastrado ("Outro"): "" enquanto a pessoa digita; null quando não é "Outro". */
  suggested_project_name?: string | null;
  /** "AAAA-MM-DD" */
  start_date: string | null;
  /** "AAAA-MM-DD" */
  end_date: string | null;
  process_number: string | null;
  /** Caminho do termo de outorga (PDF) no armazenamento; só a dona e os coordenadores recebem. */
  contract_path?: string | null;
};

export const CONTRACT_MAX_BYTES = 10 * 1024 * 1024;

// O termo de outorga é um PDF de até 10 MB.
export function validateContractFile(file: { type: string; name: string; size: number }): "type" | "size" | null {
  const isPdf = file.type === "application/pdf" || (file.type === "" && file.name.toLowerCase().endsWith(".pdf"));
  if (!isPdf) return "type";
  if (file.size > CONTRACT_MAX_BYTES) return "size";
  return null;
}

export function emptyGrant(): FundingGrant {
  return {
    agency: "cnpq",
    agency_other: null,
    grant_name: null,
    weekly_hours: null,
    monthly_value: null,
    project_id: null,
    start_date: null,
    end_date: null,
    process_number: null,
  };
}

export type GrantIssue = "agency" | "project" | "monthlyValue" | "startDate" | "endDate" | "dateOrder" | "weeklyHours";

// Campos que a tela exige numa bolsa; o número do processo é opcional. Devolve o primeiro problema, ou null.
export function validateGrant(grant: FundingGrant): GrantIssue | null {
  if (grant.agency === "other" && !grant.agency_other?.trim()) return "agency";
  if (!grant.project_id && !grant.suggested_project_name?.trim()) return "project";
  if (grant.monthly_value === null || !Number.isFinite(grant.monthly_value) || grant.monthly_value < 0) return "monthlyValue";
  if (!grant.start_date) return "startDate";
  if (!grant.end_date) return "endDate";
  if (grant.end_date < grant.start_date) return "dateOrder";
  if (grant.weekly_hours === null || !Number.isInteger(grant.weekly_hours) || grant.weekly_hours < 1 || grant.weekly_hours > 60) return "weeklyHours";
  return null;
}

// Bolsa vigente na data (AAAA-MM-DD); sem data de início ou de fim conta como aberta desse lado.
export function isGrantActive(grant: Pick<FundingGrant, "start_date" | "end_date">, today: string) {
  return (!grant.start_date || grant.start_date <= today) && (!grant.end_date || grant.end_date >= today);
}

export function hasFundingGrant(profile: { funding_grants: FundingGrant[] }) {
  return profile.funding_grants.length > 0;
}

export function getFundingGrantLabels(profile: { funding_grants: FundingGrant[] }) {
  return profile.funding_grants.map((grant) => getFundingAgencyLabel(grant.agency, grant.agency_other) ?? "");
}

// Soma das horas das bolsas vigentes hoje (data local, AAAA-MM-DD).
export function getTotalWeeklyGrantHours(grants: FundingGrant[], today: string = toLocalIsoDate(new Date())) {
  return grants.filter((grant) => isGrantActive(grant, today)).reduce((total, grant) => total + (grant.weekly_hours ?? 0), 0);
}

function toLocalIsoDate(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Quem tem bolsa vigente usa a soma das horas das bolsas; os demais informam a carga à mão.
export function getEffectiveWeeklyHours(grants: FundingGrant[], manualHours: string, today?: string) {
  const grantHours = getTotalWeeklyGrantHours(grants, today);
  if (grantHours > 0) {
    return Math.min(grantHours, 60);
  }

  const parsed = Number(manualHours);
  return manualHours.trim() !== "" && Number.isFinite(parsed) ? parsed : 0;
}

export function getRoleLabel(role: ProfileRole) {
  return t(role === "coordinator" ? "role.coordinator" : "role.researcher");
}

export function normalizarTextoOpcional(value: string) {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizarCpf(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

export function validarLattes(value: string | null) {
  if (!value) {
    return true;
  }

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function getWorkModeLabel(mode: WorkMode | undefined) {
  if (mode === "onsite") return t("workMode.onsite");
  if (mode === "remote") return t("workMode.remote");
  if (mode === "aula") return t("workMode.aula");
  return "-";
}

export function getSlotColorClassName(mode: WorkMode | undefined) {
  if (mode === "onsite") {
    return "border-success bg-success-soft text-success-dark";
  }

  if (mode === "remote") {
    return "border-primary bg-primary-soft text-primary";
  }

  if (mode === "aula") {
    return "border-warning bg-warning-soft text-warning-dark";
  }

  return "border-border bg-background text-muted hover:border-primary hover:text-primary";
}

export function getDuracaoPeriodoEmHoras(
  periodoId: PeriodoId,
  periodos: Array<{ id: string; starts_at: string; ends_at: string }>,
) {
  const periodo = periodos.find((item) => item.id === periodoId);
  if (!periodo) return 0;

  const [startH, startM] = periodo.starts_at.split(":").map(Number);
  const [endH, endM] = periodo.ends_at.split(":").map(Number);
  return (endH * 60 + endM - startH * 60 - startM) / 60;
}

export function getDiaAbreviado(label: string) {
  return label.slice(0, 3);
}

export function getCorDia(weekday: number) {
  return weekday % 2 === 1 ? "!bg-sky-50 dark:!bg-primary-soft" : "!bg-white dark:!bg-surface";
}

export function getClasseContador(total: number) {
  if (total === 0) {
    return "border-border bg-background text-muted hover:bg-surface";
  }

  if (total <= 5) {
    return "border-success bg-success-soft text-success-dark hover:bg-surface";
  }

  if (total <= 8) {
    return "border-warning-dark bg-warning text-text hover:bg-warning-soft";
  }

  return "border-danger bg-danger-soft text-danger-dark hover:bg-surface";
}

export function isSameSlot(
  a: { weekday: number; periodo: PeriodoId },
  b: { weekday: number; periodo: PeriodoId },
) {
  return a.weekday === b.weekday && a.periodo === b.periodo;
}

export type EquipmentStatus =
  | "active"
  | "stopped"
  | "maintenance"
  | "unavailable"
  | "disabled";
export type BookingStatus =
  | "pending"
  | "approved"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "rejected"
  | "failed";

export type PublicProfile = {
  id: string;
  full_name: string;
  first_name: string;
  last_name: string;
  email: string;
  role: ProfileRole;
  academic_affiliation: AcademicAffiliation | null;
  funding_grants: FundingGrant[];
  weekly_workload_hours: number | null;
  lattes_url: string | null;
  nationality_country_code: string | null;
  phone: string | null;
  bio: string | null;
  is_active: boolean;
  requires_booking_approval: boolean;
  is_maintainer: boolean;
  is_manager: boolean;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};

export type PrivateProfile = {
  profile_id: string;
  birth_date: string | null;
  cpf: string | null;
  rg: string | null;
  postal_code: string | null;
  street: string | null;
  address_number: string | null;
  address_complement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  created_at: string;
  updated_at: string;
};

export type MyProfile = PublicProfile & PrivateProfile;

export type LabSettings = {
  id: boolean;
  name: string | null;
  acronym: string | null;
  timezone: string;
  workspace_capacity: number;
  operating_weekdays: number[];
  lunch_starts_at: string;
  lunch_ends_at: string;
  dinner_starts_at: string;
  dinner_ends_at: string;
  privacy_contact_email: string | null;
  logo_light_url?: string | null;
  logo_dark_url?: string | null;
  favicon_url?: string | null;
  setup_completed_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PublicLabIdentity = {
  name: string;
  acronym: string;
  privacy_contact_email: string;
  invitation_ttl_hours: number;
  logo_light_url?: string | null;
  logo_dark_url?: string | null;
  favicon_url?: string | null;
};

export type InvitationStage = "sent" | "opened" | "accepted" | "expired" | "revoked";

export type InvitationSummary = {
  id: string;
  role: ProfileRole;
  stage: InvitationStage;
  recipient: string;
  invitedBy: string;
  createdAt: string;
  openedAt: string | null;
  acceptedAt: string | null;
  expiresAt: string;
  lastSentAt: string;
  sendCount: number;
};

export type InstallationState = {
  settings: LabSettings | null;
  completed: boolean;
};

export type Skill = {
  id: string;
  name: string;
  name_en?: string | null;
  name_es?: string | null;
  description: string | null;
  is_active: boolean;
};

export type ProfileSkill = {
  profile_id: string;
  skill_id: string;
};

export type AvailabilitySlot = {
  id: string;
  profile_id: string;
  weekday: number;
  starts_at: string;
  ends_at: string;
  schedule_period_id: string;
  periodo: PeriodoId;
  work_mode: WorkMode;
};

export type Material = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  /** Minutos que a máquina fica ocupada depois da impressão, para a peça esfriar; vem sugerido na reserva. */
  cooldown_minutes: number;
};

export type EquipmentType = {
  id: string;
  name: string;
  name_en?: string | null;
  name_es?: string | null;
  uses_material: boolean;
  is_active: boolean;
};

export type Equipment = {
  id: string;
  name: string;
  model: string | null;
  location: string | null;
  status: EquipmentStatus;
  notes: string | null;
  type_id: string;
  asset_tag: string | null;
  photo_url?: string | null;
  type?: EquipmentType | null;
  created_at: string;
  updated_at: string;
};

// Só equipamentos cujo tipo usa material (impressoras) pedem material na reserva.
export function equipmentUsesMaterial(equipment: Pick<Equipment, "type"> | null | undefined) {
  return equipment?.type?.uses_material ?? false;
}

export type EquipmentMaterial = {
  equipment_id: string;
  material_id: string;
};

export const failureReasons = ["print", "machine", "unknown"] as const;
export type FailureReason = (typeof failureReasons)[number];

export type ReleaseKind = "unreported" | "picked_up";

export type EquipmentBooking = {
  id: string;
  equipment_id: string;
  profile_id: string;
  material_id: string | null;
  spool_id: string | null;
  consumed_amount: number | null;
  project_id: string | null;
  project_name: string;
  starts_at: string;
  ends_at: string;
  estimated_duration_minutes: number;
  status: BookingStatus;
  notes: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  rejected_reason: string | null;
  rejected_at: string | null;
  rejected_by: string | null;
  approved_at: string | null;
  approved_by: string | null;
  failure_reason: FailureReason | null;
  failure_notes: string | null;
  /** A reserva que falhou e que esta tenta de novo. */
  retry_of: string | null;
  /** Tempo de impressão e o resto do tempo ocupado; nulos nas reservas feitas sem o detalhamento. */
  print_minutes: number | null;
  setup_minutes: number | null;
  buffer_minutes: number | null;
  cooldown_minutes: number | null;
  /** Onde a peça pronta é deixada para a próxima pessoa. */
  pickup_location: string | null;
  /** Quando outra pessoa liberou a máquina: "não informado" (disse que estava livre) ou "retirou a peça". */
  release_kind: ReleaseKind | null;
  released_by: string | null;
  released_at: string | null;
  updated_at: string;
  /** Nome da peça impressa (do arquivo fatiado ou digitado); null quando não foi informado. */
  print_title: string | null;
  /** Quando o dono completou o resultado de uma reserva liberada por outra pessoa. */
  result_confirmed_at: string | null;
  /** Nova previsão de quando a máquina fica livre, informada por quem a está usando. */
  expected_free_at: string | null;
  /** Pendente cancelada porque chegou a hora sem a coordenação decidir. */
  cancel_reason: "not_approved" | null;
  equipment?: Equipment | null;
  profile?: PublicProfile | null;
  material?: Material | null;
  approved_by_profile?: { full_name: string } | null;
  rejected_by_profile?: { full_name: string } | null;
  cancelled_by_profile?: { full_name: string } | null;
};

export type LabSchedulePeriod = {
  id: string;
  starts_at: string;
  ends_at: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type LabSchedulePeriodItem = {
  kind: "period";
  id: string;
  starts_at: string;
  ends_at: string;
  label: string;
  horario: string;
};

export type LabScheduleBreakItem = {
  kind: "break";
  id: "lunch" | "dinner";
  label: string;
  starts_at: string;
  ends_at: string;
  horario: string;
};

export type LabScheduleTimelineItem = LabSchedulePeriodItem | LabScheduleBreakItem;

export type MaintenanceBlock = {
  id: string;
  equipment_id: string;
  created_by: string;
  starts_at: string;
  ends_at: string;
  reason: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export const DURACAO_MINIMA_RESERVA_MINUTOS = 30;
export const DURACAO_MAXIMA_RESERVA_MINUTOS = 24 * 60;
export const INCREMENTO_RESERVA_MINUTOS = 30;

export function formatScheduleTime(value: string) {
  const [hour = "0", minute = "00"] = value.slice(0, 5).split(":");
  return minute === "00" ? `${Number(hour)}h` : `${Number(hour)}h${minute}`;
}

export function formatSchedulePeriod(startsAt: string, endsAt: string) {
  return `${formatScheduleTime(startsAt)}–${formatScheduleTime(endsAt)}`;
}

export type PresenceRange = Pick<AvailabilitySlot, "starts_at" | "ends_at" | "work_mode">;

// Turnos de um dia, em ordem; os contíguos no mesmo modo viram uma faixa só (13h30–15h30 + 15h30–17h30).
export function mergePresence(slots: PresenceRange[]): PresenceRange[] {
  const ranges: PresenceRange[] = [];
  for (const slot of [...slots].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const last = ranges[ranges.length - 1];
    if (last && last.work_mode === slot.work_mode && slot.starts_at.slice(0, 5) <= last.ends_at.slice(0, 5)) {
      if (slot.ends_at > last.ends_at) last.ends_at = slot.ends_at;
    } else {
      ranges.push({ starts_at: slot.starts_at, ends_at: slot.ends_at, work_mode: slot.work_mode });
    }
  }
  return ranges;
}

export function getScheduleSortOrder(startsAt: string) {
  const [hour = 0, minute = 0] = startsAt.slice(0, 5).split(":").map(Number);
  return hour * 60 + minute;
}

export function buildLabScheduleTimeline(
  periods: LabSchedulePeriodItem[],
  breaks: LabScheduleBreakItem[],
): LabScheduleTimelineItem[] {
  return [...periods, ...breaks].sort((left, right) =>
    left.starts_at.localeCompare(right.starts_at) || left.ends_at.localeCompare(right.ends_at));
}

export function splitName(fullName: string) {
  const [firstName = fullName, ...lastParts] = fullName.trim().split(/\s+/);

  return {
    firstName,
    lastName: lastParts.join(" "),
  };
}

// Coordenador ou responsável pela manutenção: quem pode tratar chamados e pôr equipamento em manutenção.
// Coordenação ou quem tem a marcação de gestão. Não vale para aprovar reservas ou compras, papéis e configurações.
export function canManage(profile: { role: ProfileRole; is_manager?: boolean } | null | undefined) {
  return profile?.role === "coordinator" || profile?.is_manager === true;
}

export function canMaintain(profile: { role: ProfileRole; is_maintainer?: boolean } | null | undefined) {
  return profile?.role === "coordinator" || profile?.is_maintainer === true;
}

export function mapPublicProfile(
  row: Omit<PublicProfile, "first_name" | "last_name">,
): PublicProfile {
  const { firstName, lastName } = splitName(row.full_name);

  return {
    ...row,
    first_name: firstName,
    last_name: lastName,
  };
}

export function mergeMyProfile(
  profile: Omit<PublicProfile, "first_name" | "last_name">,
  privateProfile: PrivateProfile,
): MyProfile {
  return { ...mapPublicProfile(profile), ...privateProfile };
}

function isDateOnly(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isTimeOnly(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function criarDataLocalSegura(data: string, horario: string) {
  if (!isDateOnly(data) || !isTimeOnly(horario)) {
    return null;
  }

  const [ano, mes, dia] = data.split("-").map(Number);
  const [hora, minuto] = horario.split(":").map(Number);
  const dataLocal = new Date(ano, mes - 1, dia, hora, minuto);

  if (
    dataLocal.getFullYear() !== ano ||
    dataLocal.getMonth() !== mes - 1 ||
    dataLocal.getDate() !== dia ||
    dataLocal.getHours() !== hora ||
    dataLocal.getMinutes() !== minuto
  ) {
    return null;
  }

  return dataLocal;
}

export function getTimezonePadrao() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function getPartesNoFuso(instante: Date, timezone: string) {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instante);

  const obter = (tipo: string) =>
    Number(partes.find((parte) => parte.type === tipo)?.value ?? "0");

  return {
    ano: obter("year"),
    mes: obter("month"),
    dia: obter("day"),
    hora: obter("hour") % 24,
    minuto: obter("minute"),
  };
}

// Offset (ms) a somar ao instante UTC para obter o wall-time do fuso.
function getOffsetFusoMs(instante: Date, timezone: string) {
  const { ano, mes, dia, hora, minuto } = getPartesNoFuso(instante, timezone);
  const wallTimeComoUtc = Date.UTC(ano, mes - 1, dia, hora, minuto);
  return wallTimeComoUtc - (instante.getTime() - (instante.getTime() % 60000));
}

// Constrói o instante correspondente a "data + horário" interpretados no fuso
// do laboratório (e não no fuso do navegador). Retorna null para valores
// inválidos ou wall-times que não existem no fuso (ex.: lacuna de horário de
// verão), verificando via ida e volta.
export function criarDataNoFuso(data: string, horario: string, timezone: string) {
  if (!isDateOnly(data) || !isTimeOnly(horario)) {
    return null;
  }

  const [ano, mes, dia] = data.split("-").map(Number);
  const [hora, minuto] = horario.split(":").map(Number);
  const estimativaUtc = Date.UTC(ano, mes - 1, dia, hora, minuto);
  const offset = getOffsetFusoMs(new Date(estimativaUtc), timezone);
  const instante = new Date(estimativaUtc - offset);

  const partes = getPartesNoFuso(instante, timezone);
  if (
    partes.ano !== ano ||
    partes.mes !== mes ||
    partes.dia !== dia ||
    partes.hora !== hora ||
    partes.minuto !== minuto
  ) {
    return null;
  }

  return instante;
}

export function getDataNoFuso(instante: Date, timezone: string) {
  const { ano, mes, dia } = getPartesNoFuso(instante, timezone);
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export function getHorarioNoFuso(instante: Date, timezone: string) {
  const { hora, minuto } = getPartesNoFuso(instante, timezone);
  return `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
}

// 0 = domingo, como em `availability_slots.weekday`.
export function getDiaSemanaNoFuso(instante: Date, timezone: string) {
  return new Date(`${getDataNoFuso(instante, timezone)}T12:00:00Z`).getUTCDay();
}

export function getHojeNoFuso(timezone: string) {
  return getDataNoFuso(new Date(), timezone);
}

// Soma dias a uma data AAAA-MM-DD sem depender do fuso do aparelho.
export function somarDias(data: string, dias: number) {
  const instante = new Date(`${data}T12:00:00Z`);
  instante.setUTCDate(instante.getUTCDate() + dias);
  return instante.toISOString().slice(0, 10);
}

export function calcularDuracaoMinutos(durationHours: string) {
  const duracaoHoras = Number(durationHours);
  const duracaoMinutos = duracaoHoras * 60;

  if (
    !Number.isFinite(duracaoMinutos) ||
    duracaoMinutos < DURACAO_MINIMA_RESERVA_MINUTOS ||
    duracaoMinutos > DURACAO_MAXIMA_RESERVA_MINUTOS ||
    duracaoMinutos % INCREMENTO_RESERVA_MINUTOS !== 0
  ) {
    return null;
  }

  return duracaoMinutos;
}

// Tempo de máquina ocupada numa impressora: preparo manual + impressão (do fatiador, já com o preparo da própria máquina)
// + folga para o erro da previsão + resfriamento, arredondado para meia hora.
export const PREPARO_PADRAO_MINUTOS = 30;
export const FOLGA_PADRAO_PERCENTUAL = 10;
export const EMPRESTIMO_MAXIMO_MINUTOS = 30 * 24 * 60;
export const IMPRESSAO_MAXIMA_MINUTOS = EMPRESTIMO_MAXIMO_MINUTOS;
export const OCUPACAO_MAXIMA_IMPRESSORA_MINUTOS = EMPRESTIMO_MAXIMO_MINUTOS;
export const AJUSTE_MAXIMO_IMPRESSAO_MINUTOS = 24 * 60;

export type TempoOcupado = { print: number; setup: number; buffer: number; cooldown: number };

// 10% da impressão, em múltiplos de 5 minutos, para cima.
export function sugerirFolga(printMinutes: number) {
  return printMinutes > 0 ? Math.min(AJUSTE_MAXIMO_IMPRESSAO_MINUTOS, Math.ceil((printMinutes * FOLGA_PADRAO_PERCENTUAL) / 100 / 5) * 5) : 0;
}

// "3" horas e "10" minutos; vazio vale zero. Nulo quando não é um tempo possível de uma impressão.
export function parseTempoDeImpressao(hours: string, minutes: string) {
  const h = hours.trim() === "" ? 0 : Number(hours);
  const m = minutes.trim() === "" ? 0 : Number(minutes);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0 || m > 59) return null;
  const total = h * 60 + m;
  return total >= 1 && total <= IMPRESSAO_MAXIMA_MINUTOS ? total : null;
}

// Total que o banco espera em `estimated_duration_minutes`; nulo se alguma parte for impossível.
export function calcularTempoOcupado(tempo: TempoOcupado) {
  const { print, setup, buffer, cooldown } = tempo;
  if (!Number.isInteger(print) || print < 1 || print > IMPRESSAO_MAXIMA_MINUTOS) return null;
  if (![setup, buffer, cooldown].every((valor) => Number.isInteger(valor) && valor >= 0 && valor <= AJUSTE_MAXIMO_IMPRESSAO_MINUTOS)) return null;
  const total = Math.ceil((print + setup + buffer + cooldown) / 30) * 30;
  return total <= OCUPACAO_MAXIMA_IMPRESSORA_MINUTOS ? total : null;
}

// Espelha private.booking_needs_approval: impressora segue o botão por pessoa; nos demais, só acima de 24h.
export function reservaExigeAprovacao(
  perfil: { role: ProfileRole; requires_booking_approval: boolean } | null | undefined,
  imprime: boolean,
  minutos: number,
) {
  if (perfil?.role !== "researcher") return false;
  return imprime ? perfil.requires_booking_approval : minutos > 24 * 60;
}

// Empréstimo de vários dias: da retirada à devolução, para cima em meias horas, até 30 dias.
export function calcularDuracaoEmprestimo(inicio: Date, devolucao: Date) {
  const minutos = Math.ceil((devolucao.getTime() - inicio.getTime()) / 60000 / 30) * 30;
  return minutos >= 30 && minutos <= EMPRESTIMO_MAXIMO_MINUTOS ? minutos : null;
}

// 45 min, 2h, 1h30.
export function formatarMinutos(minutos: number) {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  return resto === 0 ? `${horas}h` : `${horas}h${String(resto).padStart(2, "0")}`;
}

// O detalhamento gravado na reserva; nulo nas feitas antes dele.
export function getTempoOcupadoDaReserva(reserva: Pick<EquipmentBooking, "print_minutes" | "setup_minutes" | "buffer_minutes" | "cooldown_minutes">): TempoOcupado | null {
  if (reserva.print_minutes === null || reserva.print_minutes === undefined) return null;
  return { print: reserva.print_minutes, setup: reserva.setup_minutes ?? 0, buffer: reserva.buffer_minutes ?? 0, cooldown: reserva.cooldown_minutes ?? 0 };
}

export function reservaBloqueiaHorario(reserva: EquipmentBooking) {
  return ["pending", "approved", "in_progress"].includes(reserva.status);
}

// Reservas que "não aconteceram" (canceladas/rejeitadas) não devem ocupar a
// agenda do dia; concluídas e falhas permanecem como registro operacional.
// Cancelada ou recusada some da agenda, a não ser que já tivesse começado: aí fica como "Cancelada" até o momento do cancelamento.
export function reservaApareceNaAgenda(reserva: Pick<EquipmentBooking, "status" | "starts_at" | "cancelled_at">) {
  if (reserva.status === "cancelled") return reserva.cancelled_at !== null && new Date(reserva.cancelled_at) > new Date(reserva.starts_at);
  return reserva.status !== "rejected";
}

export function intervalosSeCruzam(
  inicioA: Date,
  fimA: Date,
  inicioB: Date,
  fimB: Date,
) {
  return inicioA < fimB && inicioB < fimA;
}

export function equipmentAcceptsMaterial(
  equipmentMaterials: EquipmentMaterial[],
  equipmentId: string,
  materialId: string,
) {
  return equipmentMaterials.some(
    (item) => item.equipment_id === equipmentId && item.material_id === materialId,
  );
}

export type EquipmentHistory = {
  equipmentId: string;
  equipment: Equipment | null;
  days: Array<{ date: string; bookings: EquipmentBooking[] }>;
};

// Equipamentos em ordem alfabética; dias do mais recente ao mais antigo; dentro do dia, em ordem de horário. A reserva
// conta no dia em que começa, no fuso do laboratório.
export function groupBookingsByEquipmentAndDay(bookings: EquipmentBooking[], timezone: string): EquipmentHistory[] {
  const groups = new Map<string, { equipment: Equipment | null; days: Map<string, EquipmentBooking[]> }>();
  for (const booking of [...bookings].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())) {
    const group = groups.get(booking.equipment_id) ?? { equipment: booking.equipment ?? null, days: new Map<string, EquipmentBooking[]>() };
    const date = getDataNoFuso(new Date(booking.starts_at), timezone);
    group.days.set(date, [...(group.days.get(date) ?? []), booking]);
    groups.set(booking.equipment_id, group);
  }

  return [...groups]
    .map(([equipmentId, { equipment, days }]) => ({
      equipmentId,
      equipment,
      days: [...days].sort(([a], [b]) => b.localeCompare(a)).map(([date, list]) => ({ date, bookings: list })),
    }))
    .sort((a, b) => (a.equipment?.name ?? "").localeCompare(b.equipment?.name ?? ""));
}

// "Em andamento" só termina quando alguém marca o resultado; passado o horário, a reserva está esperando isso.
export function isAwaitingCompletion(reserva: Pick<EquipmentBooking, "status" | "ends_at">, agora: Date) {
  return reserva.status === "in_progress" && new Date(reserva.ends_at) <= agora;
}

/** Valor do campo "Início" para reservar a partir de agora. */
export const INICIO_AGORA = "agora";

// O banco recusa início no passado: "agora" é o próximo múltiplo de 5 minutos, com pelo menos 1 minuto de folga.
export function getInicioAgora(agora: Date) {
  const passo = 5 * 60 * 1000;
  return new Date(Math.ceil((agora.getTime() + 60 * 1000) / passo) * passo);
}

// Quem está aguardando finalização continua ocupando o equipamento, do fim marcado até o meio-período em curso.
export function getAwaitingSpan(reserva: Pick<EquipmentBooking, "status" | "ends_at">, dayStart: Date, agora: Date) {
  const nowMinute = (agora.getTime() - dayStart.getTime()) / 60000;
  if (!isAwaitingCompletion(reserva, agora) || nowMinute < 0 || nowMinute >= 24 * 60) return null;
  const from = Math.max(0, (new Date(reserva.ends_at).getTime() - dayStart.getTime()) / 60000);
  const to = Math.min(24 * 60, (Math.floor(nowMinute / 30) + 1) * 30);
  return { from, to };
}

// Trecho de um intervalo dentro do dia, em minutos desde a meia-noite; null se não passa por ele.
/**
 * Reserva concluída ou que falhou antes da hora ocupa o equipamento só até o momento em que terminou;
 * o horário planejado continua guardado, mas a linha do tempo mostra o fim de verdade.
 */
export function comFimReal<T extends Pick<EquipmentBooking, "status" | "starts_at" | "ends_at" | "updated_at" | "released_at">>(reserva: T): T {
  if (reserva.status !== "completed" && reserva.status !== "failed") return reserva;
  const fim = new Date(reserva.released_at ?? reserva.updated_at).getTime();
  if (Number.isNaN(fim) || fim >= new Date(reserva.ends_at).getTime() || fim <= new Date(reserva.starts_at).getTime()) return reserva;
  return { ...reserva, ends_at: new Date(fim).toISOString() };
}

/**
 * Programado x real de uma reserva que terminou antes da hora (concluída, com problema ou cancelada depois de começar).
 * Devolve null quando ela durou o que estava previsto.
 */
export function getPeriodoProgramadoEReal(reserva: Pick<EquipmentBooking, "status" | "starts_at" | "ends_at" | "updated_at" | "released_at" | "cancelled_at" | "estimated_duration_minutes">) {
  const inicio = new Date(reserva.starts_at).getTime();
  let fimProgramado = new Date(reserva.ends_at).getTime();
  let fimReal: number;
  if (reserva.status === "cancelled") {
    if (!reserva.cancelled_at || new Date(reserva.cancelled_at).getTime() <= inicio) return null;
    // O banco encurta o fim ao cancelar; o tempo previsto continua em `estimated_duration_minutes`.
    fimProgramado = Math.max(fimProgramado, inicio + reserva.estimated_duration_minutes * 60000);
    fimReal = new Date(reserva.cancelled_at).getTime();
  } else if (reserva.status === "completed" || reserva.status === "failed") {
    fimReal = new Date(reserva.released_at ?? reserva.updated_at).getTime();
  } else {
    return null;
  }
  if (Number.isNaN(fimReal) || fimReal <= inicio || fimReal >= fimProgramado) return null;
  return {
    programado: { starts_at: reserva.starts_at, ends_at: new Date(fimProgramado).toISOString() },
    real: { starts_at: reserva.starts_at, ends_at: new Date(fimReal).toISOString() },
    minutosReais: Math.max(1, Math.round((fimReal - inicio) / 60000)),
  };
}

/** O que identifica a reserva nos cartões e listas: o título da impressão, ou o nome do projeto quando não há. */
export function getTituloReserva(reserva: Pick<EquipmentBooking, "print_title" | "project_name">) {
  return reserva.print_title?.trim() || reserva.project_name;
}

export function getMinutesInDay(interval: { starts_at: string; ends_at: string }, dayStart: Date) {
  const from = Math.max(0, (new Date(interval.starts_at).getTime() - dayStart.getTime()) / 60000);
  const to = Math.min(24 * 60, (new Date(interval.ends_at).getTime() - dayStart.getTime()) / 60000);
  return to > from ? { from, to } : null;
}

// Faixa de horas da linha do tempo: os turnos do laboratório (9h–18h se não houver), alargados para caber o que
// acontece no dia, inclusive impressões que atravessam a noite. Sempre em horas cheias.
export function getDayTimelineRange(
  periodos: Array<{ starts_at: string; ends_at: string; is_active: boolean }>,
  intervals: Array<{ starts_at: string; ends_at: string }>,
  dayStart: Date,
) {
  const ativos = periodos.filter((periodo) => periodo.is_active);
  let from = ativos.length > 0 ? Math.min(...ativos.map((periodo) => getScheduleSortOrder(periodo.starts_at))) : 9 * 60;
  let to = ativos.length > 0 ? Math.max(...ativos.map((periodo) => getScheduleSortOrder(periodo.ends_at))) : 18 * 60;
  for (const interval of intervals) {
    const inDay = getMinutesInDay(interval, dayStart);
    if (!inDay) continue;
    from = Math.min(from, inDay.from);
    to = Math.max(to, inDay.to);
  }
  return { from: Math.floor(from / 60) * 60, to: Math.ceil(to / 60) * 60 };
}

export function findConflictingBooking(
  bookings: EquipmentBooking[],
  inicio: Date,
  fim: Date,
  excludeBookingId?: string | null,
) {
  return (
    bookings.find((reserva) => {
      return (
        reserva.id !== excludeBookingId &&
        reservaBloqueiaHorario(reserva) &&
        intervalosSeCruzam(inicio, fim, new Date(reserva.starts_at), new Date(reserva.ends_at))
      );
    }) ?? null
  );
}

export function findConflictingMaintenanceBlock(
  blocks: MaintenanceBlock[],
  inicio: Date,
  fim: Date,
) {
  return (
    blocks.find((block) =>
      intervalosSeCruzam(inicio, fim, new Date(block.starts_at), new Date(block.ends_at)),
    ) ?? null
  );
}

export function reservaPodeSerCancelada(reserva: EquipmentBooking) {
  return ["pending", "approved", "in_progress"].includes(reserva.status);
}

export function reservaPodeSerEditada(reserva: EquipmentBooking) {
  return ["pending", "approved"].includes(reserva.status);
}

export function getMensagemErroReserva(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  const codigos = [
    "booking_conflict",
    "maintenance_conflict",
    "equipment_dedicated",
    "incompatible_material",
    "material_required",
    "spool_not_available",
    "equipment_unavailable",
    "equipment_not_found",
    "invalid_start_time",
    "booking_not_editable",
    "invalid_booking_status_transition",
    "booking_not_started",
    "booking_not_cancellable",
    "active_profile_required",
    "booking_forbidden",
    "coordinator_required",
    "project_required",
    "project_not_available",
    "invalid_duration",
    "invalid_interval",
    "reason_required",
    "booking_not_found",
    "booking_not_extendable",
    "extension_too_short",
    "retry_not_allowed",
    "invalid_failure_reason",
    "failure_notes_too_long",
    "invalid_release_kind",
    "pickup_not_allowed",
  ] as const;

  const correspondente = codigos.find((codigo) => message.includes(codigo));
  if (correspondente) {
    return t(`bookingError.${correspondente}`);
  }

  return message || t("bookingError.fallback");
}

export function getProximosStatusReserva(status: BookingStatus): BookingStatus[] {
  const transitions: Record<BookingStatus, BookingStatus[]> = {
    pending: ["approved", "rejected", "cancelled"],
    approved: ["in_progress", "cancelled"],
    in_progress: ["completed", "failed", "cancelled"],
    completed: [],
    cancelled: [],
    rejected: [],
    failed: [],
  };

  return transitions[status];
}

// Rótulo do botão que registra o resultado: igual para qualquer equipamento ("Finalizar" e "Deu problema").
export function getRotuloDaAcao(status: BookingStatus, _imprime: boolean) {
  if (status === "completed") return t("bookings.action.returned");
  if (status === "failed") return t("bookings.action.problem");
  return t(`bookings.action.${status as "approved" | "rejected" | "in_progress"}`);
}

export function getFailureReasonLabel(reason: FailureReason) {
  return t(`failureReason.${reason}`);
}

// "Problema no equipamento · bico entupido"; null quando a falha ficou sem motivo.
export function describeFailure(booking: Pick<EquipmentBooking, "status" | "failure_reason" | "failure_notes">) {
  if (booking.status !== "failed" || !booking.failure_reason) return null;
  return [getFailureReasonLabel(booking.failure_reason), booking.failure_notes].filter(Boolean).join(" · ");
}

// Quem reservou conduz a própria reserva (iniciar, concluir, falha); o resto é da coordenação.
// Não há botão de iniciar: a reserva aprovada começa sozinha na hora, ou a pessoa diz que a máquina está livre.
export function getAcoesDaReserva(booking: Pick<EquipmentBooking, "status" | "profile_id" | "starts_at">, profileId: string | undefined, isCoordinator: boolean, _now: Date) {
  const transicoes = getProximosStatusReserva(booking.status).filter((status) => status !== "cancelled" && status !== "in_progress");
  if (isCoordinator) return transicoes;
  if (booking.profile_id !== profileId) return [];
  return transicoes.filter((status) => status === "completed" || status === "failed");
}

export type ReservaEsperando = { booking: EquipmentBooking; blocker: EquipmentBooking };

// Reservas aprovadas cuja hora chegou e cuja máquina ainda está com a reserva anterior, que ninguém liberou.
export function getReservasEsperandoMaquina(bookings: EquipmentBooking[], now: Date): ReservaEsperando[] {
  const agora = now.getTime();
  return bookings
    .filter((booking) => booking.status === "approved" && new Date(booking.starts_at).getTime() <= agora && new Date(booking.ends_at).getTime() > agora)
    .flatMap((booking) => {
      const blocker = bookings.find((item) => item.id !== booking.id && item.equipment_id === booking.equipment_id && item.status === "in_progress");
      return blocker ? [{ booking, blocker }] : [];
    })
    .sort((a, b) => new Date(a.booking.starts_at).getTime() - new Date(b.booking.starts_at).getTime());
}

// Reservas de uma pessoa fechadas por outra (disse "está livre" ou retirou a peça) e ainda sem resultado confirmado.
export function getResultadosPorInformar(bookings: EquipmentBooking[], profileId: string | undefined) {
  if (!profileId) return [];
  return bookings.filter(
    (booking) => booking.profile_id === profileId && booking.release_kind !== null && booking.result_confirmed_at === null && ["completed", "failed"].includes(booking.status),
  );
}

// Opções do aviso de atraso: contam de agora, em horários redondos.
export function getOpcoesDeAtraso(now: Date) {
  return [30, 60, 120, 240, 480, 1440].map((minutos) => {
    const alvo = new Date(now.getTime() + minutos * 60 * 1000);
    alvo.setSeconds(0, 0);
    alvo.setMinutes(Math.ceil(alvo.getMinutes() / 5) * 5);
    return { minutes: minutos, expectedFreeAt: alvo.toISOString() };
  });
}

const MEIA_HORA = 30 * 60 * 1000;

// Opções de "Mais tempo": contam do fim previsto (ou de agora, se já passou) e param na próxima reserva ou manutenção.
export function getOpcoesDeExtensao(
  booking: EquipmentBooking,
  bookings: EquipmentBooking[],
  maintenance: MaintenanceBlock[],
  now: Date,
) {
  const fim = new Date(booking.ends_at).getTime();
  const proximo =
    [
      ...bookings.filter((item) => item.id !== booking.id && item.equipment_id === booking.equipment_id && reservaBloqueiaHorario(item)),
      ...maintenance.filter((item) => item.equipment_id === booking.equipment_id),
    ]
      .filter((item) => new Date(item.ends_at).getTime() > fim)
      .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())[0] ?? null;
  // Meias horas que faltam só para o novo fim alcançar o momento atual.
  const atraso = Math.max(0, Math.ceil((now.getTime() - fim) / MEIA_HORA)) * 30;
  const opcoes = [30, 60, 120, 240]
    .map((acrescimo) => {
      const extraMinutes = atraso + acrescimo;
      const termina = new Date(fim + extraMinutes * 60 * 1000);
      return { extraMinutes, endsAt: termina.toISOString(), allowed: !proximo || termina.getTime() <= new Date(proximo.starts_at).getTime() };
    })
    .filter((opcao) => booking.estimated_duration_minutes + opcao.extraMinutes <= EMPRESTIMO_MAXIMO_MINUTOS);
  return { opcoes, proximo };
}

export function getEquipmentStatusLabel(status: EquipmentStatus) {
  return t(`equipmentStatus.${status}`);
}

export function getBookingStatusLabel(status: BookingStatus) {
  return t(`bookingStatus.${status}`);
}
