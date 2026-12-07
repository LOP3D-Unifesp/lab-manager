import type { EquipmentDedication } from "./dedications";
import type { TimeEntry, TimeReportRow } from "./taskTime";
import type { TaskComment } from "./taskComments";
import type { TaskAttachment, TaskBookingSummary, TaskPurchaseSummary } from "./taskAttachments";
import { getLocale, t } from "../i18n";
import { supabase } from "./supabaseClient";
import type { BookingFileInfo } from "./gcode3mf";
import type { MyTimerEntry } from "./timerCheck";
import type { AppNotification, NotificationGroup } from "./notifications";
import type { FeedbackKind, FeedbackReport, MyFeedback, FeedbackStatus } from "./feedback";
import type { MaintenanceRequest, MaintenanceRequestStatus, MaintenanceUrgency } from "./maintenanceRequests";
import type { MaintenancePurchase, PurchaseRequest, PurchaseStatus, PurchaseUrgency } from "./purchases";
import type {
  CatalogMaterial,
  MaterialCategory,
  MaterialSpool,
  MaterialUnit,
  SpoolStatus,
} from "./inventory";
import type {
  FundingAgencyRecord,
  FundingCategory,
  Project,
  ProjectFunding,
  ProjectKind,
  ProjectStatus,
  PersonalOrder,
  ProjectTask,
  TaskPriority,
  TaskStatus,
  ProjectDirectoryEntry,
  ProjectJoinRequest,
  ProjectMember,
} from "./projects";
import type { CatalogSuggestion, CatalogSuggestionKind, MyCatalogSuggestion } from "./catalogSuggestions";
import {
  AvailabilitySlot,
  AcademicAffiliation,
  BookingStatus,
  FundingAgency,
  FundingGrant,
  InvitationStage,
  InvitationSummary,
  InstallationState,
  LabSchedulePeriod,
  LabSettings,
  MaintenanceBlock,
  Material,
  Equipment,
  EquipmentBooking,
  FailureReason,
  EquipmentMaterial,
  EquipmentType,
  EquipmentStatus,
  PublicProfile,
  PublicLabIdentity,
  ProfileRole,
  ProfileSkill,
  Skill,
  WorkMode,
  mapPublicProfile,
  getScheduleSortOrder,
  type PeriodoId,
} from "./domain";

function client() {
  if (!supabase) {
    throw new Error(t("auth.errNotConfigured"));
  }

  return supabase;
}

function throwIfError(error: unknown) {
  if (!error) return;
  if (error instanceof Error) throw error;

  if (typeof error === "object" && error !== null) {
    const typedError = error as Record<string, unknown>;
    const text = [typedError.message, typedError.details, typedError.hint, typedError.code]
      .filter((value): value is string => typeof value === "string" && value.length > 0)
      .join(" | ");
    throw new Error(text || JSON.stringify(typedError));
  }

  throw new Error(String(error));
}

export const publicProfileSelect = [
  "id",
  "full_name",
  "email",
  "role",
  "academic_affiliation",
  "funding_grants:profile_funding_grants(id, agency, agency_other, grant_name, weekly_hours, monthly_value, project_id, suggested_project_name, start_date, end_date, process_number)",
  "weekly_workload_hours",
  "lattes_url",
  "nationality_country_code",
  "phone",
  "bio",
  "is_active",
  "requires_booking_approval",
  "is_maintainer",
  "is_manager",
  "avatar_url",
  "created_at",
  "updated_at",
].join(", ");

export type ProfileInput = {
  fullName: string;
  academicAffiliation: AcademicAffiliation | null;
  birthDate: string | null;
  weeklyWorkloadHours: number | null;
  lattesUrl: string | null;
  cpf: string | null;
  rg: string | null;
  postalCode: string | null;
  street: string | null;
  addressNumber: string | null;
  addressComplement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  nationalityCountryCode: string | null;
  phone: string | null;
  bio: string | null;
};

function mapGrant(grant: FundingGrant): FundingGrant {
  return {
    id: grant.id,
    agency: grant.agency,
    agency_other: grant.agency_other,
    grant_name: grant.grant_name,
    weekly_hours: grant.weekly_hours,
    monthly_value: grant.monthly_value,
    project_id: grant.project_id,
    suggested_project_name: grant.project_id ? null : (grant.suggested_project_name?.trim() || null),
    start_date: grant.start_date,
    end_date: grant.end_date,
    process_number: grant.process_number,
  };
}

// Grava de uma vez todas as bolsas da pessoa (a RPC troca o conjunto inteiro) e devolve o que ficou salvo.
// O termo de cada bolsa vai junto em contract_path, senão ele se perderia na troca.
export async function replaceMyFundingGrants(profileId: string, grants: FundingGrant[]) {
  const { data, error } = await client().rpc("replace_profile_funding_grants", {
    p_profile_id: profileId,
    p_grants: grants.map((grant) => ({
      ...mapGrant(grant),
      id: undefined,
      agency_other: grant.agency === "other" ? grant.agency_other : null,
      contract_path: grant.contract_path ?? null,
    })),
  });
  throwIfError(error);

  return ((data ?? []) as FundingGrant[]).map((grant) => ({ ...mapGrant(grant), contract_path: grant.contract_path ?? null }));
}

const CONTRACT_BUCKET = "grant-contracts";

// Termos de outorga das bolsas de uma pessoa ({ id da bolsa: caminho }); só a dona e os coordenadores podem ler.
export async function getGrantContracts(profileId: string) {
  const { data, error } = await client().rpc("get_grant_contracts", { p_profile_id: profileId });
  throwIfError(error);
  const contracts: Record<string, string> = {};
  for (const row of (data ?? []) as Array<{ grant_id: string; contract_path: string }>) {
    contracts[row.grant_id] = row.contract_path;
  }
  return contracts;
}

async function removeContractFile(path: string | null) {
  if (!path) return;
  // Apagar o arquivo antigo é limpeza: se falhar, o termo novo já está ligado à bolsa.
  await client().storage.from(CONTRACT_BUCKET).remove([path]);
}

// Sobe o PDF, liga à bolsa já salva e apaga o arquivo anterior. Devolve o novo caminho.
export async function uploadGrantContract(profileId: string, grantId: string, file: File) {
  const path = `${profileId}/${crypto.randomUUID()}.pdf`;
  const { error: uploadError } = await client().storage.from(CONTRACT_BUCKET).upload(path, file, { contentType: "application/pdf" });
  throwIfError(uploadError);
  const { data, error } = await client().rpc("set_grant_contract", { p_grant_id: grantId, p_path: path });
  if (error) {
    await removeContractFile(path);
    throwIfError(error);
  }
  await removeContractFile((data as string | null) ?? null);
  return path;
}

export async function removeGrantContract(grantId: string) {
  const { data, error } = await client().rpc("set_grant_contract", { p_grant_id: grantId, p_path: null as unknown as string }); // o gerador de tipos não marca o argumento como anulável
  throwIfError(error);
  await removeContractFile((data as string | null) ?? null);
}

// Apaga arquivos de termos que ficaram sem bolsa (bolsa removida).
export async function deleteGrantContractFiles(paths: string[]) {
  if (paths.length === 0) return;
  await client().storage.from(CONTRACT_BUCKET).remove(paths);
}

// Endereço temporário (1 hora) para abrir o termo.
export async function getGrantContractUrl(path: string) {
  const { data, error } = await client().storage.from(CONTRACT_BUCKET).createSignedUrl(path, 3600);
  throwIfError(error);
  return data?.signedUrl ?? "";
}

function profileRpcArgs(params: ProfileInput) {
  return {
    p_full_name: params.fullName,
    p_academic_affiliation: params.academicAffiliation ?? undefined,
    p_birth_date: params.birthDate ?? undefined,
    p_weekly_workload_hours: params.weeklyWorkloadHours ?? undefined,
    p_lattes_url: params.lattesUrl ?? undefined,
    p_cpf: params.cpf ?? undefined,
    p_rg: params.rg ?? undefined,
    p_postal_code: params.postalCode ?? undefined,
    p_street: params.street ?? undefined,
    p_address_number: params.addressNumber ?? undefined,
    p_address_complement: params.addressComplement ?? undefined,
    p_neighborhood: params.neighborhood ?? undefined,
    p_city: params.city ?? undefined,
    p_state: params.state ?? undefined,
    p_country: params.country ?? undefined,
    p_nationality_country_code: params.nationalityCountryCode ?? undefined,
    p_phone: params.phone ?? undefined,
    p_bio: params.bio ?? undefined,
  };
}

export async function listProfiles() {
  const { data, error } = await client()
    .from("profiles")
    .select(publicProfileSelect)
    .eq("is_active", true)
    .order("full_name");

  throwIfError(error);
  return ((data ?? []) as unknown as Array<Omit<PublicProfile, "first_name" | "last_name">>).map(
    mapPublicProfile,
  );
}

// Perfil ativo de uma pessoa (ou null se não existe ou está inativo), para a página de detalhe.
export async function getProfile(id: string) {
  const { data, error } = await client().from("profiles").select(publicProfileSelect).eq("id", id).eq("is_active", true).maybeSingle();
  throwIfError(error);
  return data ? mapPublicProfile(data as unknown as Omit<PublicProfile, "first_name" | "last_name">) : null;
}

export async function updateMyProfile(params: ProfileInput) {
  const { data, error } = await client().rpc("update_my_profile", profileRpcArgs(params));
  throwIfError(error);
  const profileRow = data as unknown as Omit<
    PublicProfile,
    "first_name" | "last_name" | "funding_grants"
  >;
  // As bolsas têm o próprio cartão e o próprio botão Salvar; aqui só se relê o que já está salvo.
  const saved = await getProfile(profileRow.id);
  return mapPublicProfile({ ...profileRow, funding_grants: saved?.funding_grants ?? [] });
}

export async function createMyProfile(params: ProfileInput) {
  const { data, error } = await client().rpc("create_profile", profileRpcArgs(params));
  throwIfError(error);
  const profileRow = data as unknown as Omit<
    PublicProfile,
    "first_name" | "last_name" | "funding_grants"
  >;
  return mapPublicProfile({ ...profileRow, funding_grants: [] });
}

export async function inviteUser(email: string, role: ProfileRole) {
  const { data, error } = await client().functions.invoke("invite-user", {
    body: { email: email.trim().toLowerCase(), role },
  });
  throwIfError(error);
  return data;
}

async function invitationFunction(action: "resend" | "revoke", invitationId: string) {
  const { data, error } = await client().functions.invoke("manage-invitation", {
    body: { action, invitationId },
  });
  throwIfError(error);
  return data;
}

export async function resendInvitation(invitationId: string) {
  return invitationFunction("resend", invitationId);
}

export async function revokeInvitation(invitationId: string) {
  return invitationFunction("revoke", invitationId);
}

export async function markInvitationOpened() {
  const { error } = await client().rpc("record_invitation_opened");
  throwIfError(error);
}

export async function getPublicLabIdentity(): Promise<PublicLabIdentity | null> {
  const { data, error } = await client().rpc("get_public_lab_identity");
  throwIfError(error);
  return ((data ?? [])[0] ?? null) as PublicLabIdentity | null;
}

export async function listInvitations(): Promise<InvitationSummary[]> {
  const { data, error } = await client()
    .from("invitations")
    .select(
      "id, email, role, status, invited_by, accepted_by, created_at, opened_at, accepted_at, expires_at, last_sent_at, send_count",
    )
    .order("created_at", { ascending: false });
  throwIfError(error);

  const invitations = (data ?? []) as Array<{
    id: string;
    email: string | null;
    role: ProfileRole;
    status: "pending" | "accepted" | "expired" | "revoked";
    invited_by: string;
    accepted_by: string | null;
    created_at: string;
    opened_at: string | null;
    accepted_at: string | null;
    expires_at: string;
    last_sent_at: string;
    send_count: number;
  }>;
  const profileIds = Array.from(
    new Set(invitations.flatMap((item) => [item.invited_by, item.accepted_by].filter(Boolean))),
  ) as string[];
  const { data: profiles, error: profilesError } = profileIds.length
    ? await client().from("profiles").select("id, full_name, email").in("id", profileIds)
    : { data: [], error: null };
  throwIfError(profilesError);
  const byId = new Map((profiles ?? []).map((item) => [item.id, item]));

  return invitations.map((invitation) => {
    const stage: InvitationStage = invitation.status === "pending"
      ? invitation.opened_at ? "opened" : "sent"
      : invitation.status;
    const acceptedProfile = invitation.accepted_by ? byId.get(invitation.accepted_by) : null;

    return {
      id: invitation.id,
      role: invitation.role,
      stage,
      recipient: invitation.email ?? acceptedProfile?.email ?? acceptedProfile?.full_name ?? "Dados removidos",
      invitedBy: byId.get(invitation.invited_by)?.full_name ?? t("invites.coordinatorUnavailable"),
      createdAt: invitation.created_at,
      openedAt: invitation.opened_at,
      acceptedAt: invitation.accepted_at,
      expiresAt: invitation.expires_at,
      lastSentAt: invitation.last_sent_at,
      sendCount: invitation.send_count,
    };
  });
}

export async function setMyPassword(password: string) {
  const { error } = await client().auth.updateUser({ password });
  throwIfError(error);
}

export async function uploadMyAvatar(file: File) {
  const { data: userData, error: userError } = await client().auth.getUser();
  throwIfError(userError);

  const userId = userData.user?.id;
  if (!userId) {
    throw new Error(t("auth.errNotAuthenticated"));
  }

  const extension = ({ "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[file.type] ?? "png";
  const path = `${userId}/avatar.${extension}`;

  const { error: uploadError } = await client()
    .storage.from("avatars")
    .upload(path, file, { upsert: true, contentType: file.type });
  throwIfError(uploadError);

  const { data: publicUrlData } = client().storage.from("avatars").getPublicUrl(path);
  const avatarUrl = `${publicUrlData.publicUrl}?v=${Date.now()}`;

  const { data, error } = await client().rpc("set_my_avatar_url", { p_avatar_url: avatarUrl });
  throwIfError(error);

  return (data as { avatar_url: string | null }).avatar_url;
}

export type LogoVariant = "light" | "dark" | "favicon";
export const LAB_LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LAB_LOGO_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

// Sobe o logo de uma versão (clara ou escura) e aponta `lab_settings` para ele. Só coordenadores (RLS + RPC).
export async function validateLabLogoFile(file: File) {
  if (!LAB_LOGO_EXTENSIONS[file.type]) throw new Error(t("logo.errType"));
  if (file.size > LAB_LOGO_MAX_BYTES) throw new Error(t("logo.errSize"));
  if (file.type === "image/svg+xml") {
    // O SVG só é exibido como <img> (que não executa script); esta checagem é uma camada extra, não a proteção.
    const text = await file.text();
    if (/<script|\son[a-z]+\s*=|javascript:/i.test(text)) throw new Error(t("logo.errSvg"));
  }
}

export async function uploadLabLogo(variant: LogoVariant, file: File) {
  await validateLabLogoFile(file);
  const extension = LAB_LOGO_EXTENSIONS[file.type];

  const storage = client().storage.from("lab-logo");
  const path = `logo-${variant}.${extension}`;
  // Remove versões antigas com outra extensão para não sobrar arquivo órfão.
  const others = Object.values(LAB_LOGO_EXTENSIONS)
    .filter((item) => item !== extension)
    .map((item) => `logo-${variant}.${item}`);
  await storage.remove(others);

  const { error: uploadError } = await storage.upload(path, file, { upsert: true, contentType: file.type });
  throwIfError(uploadError);

  const { data: publicUrlData } = storage.getPublicUrl(path);
  const { error } = await client().rpc("set_lab_logo", {
    p_variant: variant,
    p_url: `${publicUrlData.publicUrl}?v=${Date.now()}`,
  });
  throwIfError(error);
}

export async function removeLabLogo(variant: LogoVariant) {
  const { error } = await client().rpc("set_lab_logo", { p_variant: variant, p_url: null as unknown as string });
  throwIfError(error);
  await client()
    .storage.from("lab-logo")
    .remove(Object.values(LAB_LOGO_EXTENSIONS).map((item) => `logo-${variant}.${item}`));
}

// Colunas de `lab_settings` lidas pelo app (usada aqui e em src/lib/auth.tsx, para não divergirem).
export const LAB_SETTINGS_COLUMNS =
  "id, name, acronym, timezone, workspace_capacity, operating_weekdays, lunch_starts_at, lunch_ends_at, dinner_starts_at, dinner_ends_at, privacy_contact_email, logo_light_url, logo_dark_url, favicon_url, setup_completed_at, created_by, updated_by, created_at, updated_at";

export async function getInstallationState(): Promise<InstallationState> {
  const { data, error } = await client()
    .from("lab_settings")
    .select(LAB_SETTINGS_COLUMNS)
    .eq("id", true)
    .maybeSingle();

  throwIfError(error);
  const settings = (data ?? null) as LabSettings | null;
  return { settings, completed: Boolean(settings?.setup_completed_at) };
}

export async function completeInstallation(params: {
  name: string;
  acronym: string;
  timezone: string;
  privacyContactEmail: string;
}) {
  const { data, error } = await client().rpc("complete_lab_installation", {
    p_name: params.name.trim(),
    p_acronym: params.acronym.trim(),
    p_timezone: params.timezone,
    p_privacy_contact_email: params.privacyContactEmail.trim().toLowerCase(),
  });

  throwIfError(error);
  return data as LabSettings;
}

export async function updateLabSettings(params: {
  name: string;
  acronym: string;
  timezone: string;
  privacyContactEmail: string;
  workspaceCapacity: number;
  operatingWeekdays: number[];
}) {
  const { data, error } = await client().rpc("update_lab_configuration", {
    p_name: params.name.trim(),
    p_acronym: params.acronym.trim(),
    p_timezone: params.timezone,
    p_privacy_contact_email: params.privacyContactEmail.trim().toLowerCase(),
    p_workspace_capacity: params.workspaceCapacity,
    p_operating_weekdays: params.operatingWeekdays,
  });

  throwIfError(error);
  return data as LabSettings;
}

// Timer das tarefas (só o coordenador altera): depois de quantos minutos pausar e a
// tolerância do fim do expediente. Lido à parte das demais configurações, só pela tela de administração.
export async function getTimerSettings() {
  const { data, error } = await client().from("lab_settings").select("timer_checkin_minutes, timer_checkin_since, timer_grace_minutes").eq("id", true).single();
  throwIfError(error);
  return data as { timer_checkin_minutes: number; timer_checkin_since: string; timer_grace_minutes: number };
}

export async function updateTimerCheckin(params: { minutes: number; graceMinutes: number }) {
  const { error } = await client().rpc("update_timer_checkin", { p_minutes: params.minutes, p_grace_minutes: params.graceMinutes });
  throwIfError(error);
}

export async function listLabSchedulePeriods(includeInactive = false) {
  let query = client().from("lab_schedule_periods")
    .select("id, starts_at, ends_at, sort_order, is_active, created_at, updated_at")
    .order("starts_at").order("ends_at");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data, error } = await query;
  throwIfError(error);
  return (data ?? []) as LabSchedulePeriod[];
}

export async function saveLabSchedulePeriod(params: {
  id?: string; startsAt: string; endsAt: string; isActive: boolean;
}) {
  const { data, error } = await client().rpc("save_lab_schedule_period", {
    p_id: params.id ?? (null as unknown as string), p_starts_at: params.startsAt, p_ends_at: params.endsAt,
    p_sort_order: getScheduleSortOrder(params.startsAt), p_is_active: params.isActive,
  });
  throwIfError(error);
  return data as LabSchedulePeriod;
}

export async function updateLabBreaks(params: {
  lunchStartsAt: string; lunchEndsAt: string; dinnerStartsAt: string; dinnerEndsAt: string;
}) {
  const { data, error } = await client().rpc("update_lab_breaks", {
    p_lunch_starts_at: params.lunchStartsAt,
    p_lunch_ends_at: params.lunchEndsAt,
    p_dinner_starts_at: params.dinnerStartsAt,
    p_dinner_ends_at: params.dinnerEndsAt,
  });
  throwIfError(error);
  return data as LabSettings;
}

export async function updateProfileRole(profileId: string, role: ProfileRole) {
  const { data, error } = await client()
    .from("profiles")
    .update({ role })
    .eq("id", profileId)
    .select(publicProfileSelect)
    .single();

  throwIfError(error);
  return mapPublicProfile(data as unknown as Omit<PublicProfile, "first_name" | "last_name">);
}

export async function updateRequiresBookingApproval(profileId: string, value: boolean) {
  const { data, error } = await client()
    .from("profiles")
    .update({ requires_booking_approval: value })
    .eq("id", profileId)
    .select(publicProfileSelect)
    .single();

  throwIfError(error);
  return mapPublicProfile(data as unknown as Omit<PublicProfile, "first_name" | "last_name">);
}

export async function updateIsManager(profileId: string, value: boolean) {
  const { data, error } = await client()
    .from("profiles")
    .update({ is_manager: value })
    .eq("id", profileId)
    .select(publicProfileSelect)
    .single();

  throwIfError(error);
  return mapPublicProfile(data as unknown as Omit<PublicProfile, "first_name" | "last_name">);
}

export async function updateIsMaintainer(profileId: string, value: boolean) {
  const { data, error } = await client()
    .from("profiles")
    .update({ is_maintainer: value })
    .eq("id", profileId)
    .select(publicProfileSelect)
    .single();

  throwIfError(error);
  return mapPublicProfile(data as unknown as Omit<PublicProfile, "first_name" | "last_name">);
}

export async function listSkills(includeInactive = false) {
  let query = client()
    .from("skills")
    .select("id, name, name_en, name_es, description, is_active")
    .order("name");

  if (!includeInactive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  throwIfError(error);
  return (data ?? []) as Skill[];
}

export async function createSkill(params: { name: string; name_en?: string | null; name_es?: string | null; description: string | null }) {
  const { data, error } = await client()
    .from("skills")
    .insert({ name: params.name.trim(), name_en: params.name_en ?? null, name_es: params.name_es ?? null, description: params.description, is_active: true })
    .select("id, name, name_en, name_es, description, is_active")
    .single();
  throwIfError(error);
  return data as Skill;
}

export async function updateSkill(
  id: string,
  params: { name: string; name_en?: string | null; name_es?: string | null; description: string | null; isActive: boolean },
) {
  const { data, error } = await client()
    .from("skills")
    .update({
      name: params.name.trim(),
      name_en: params.name_en ?? null,
      name_es: params.name_es ?? null,
      description: params.description,
      is_active: params.isActive,
    })
    .eq("id", id)
    .select("id, name, name_en, name_es, description, is_active")
    .single();
  throwIfError(error);
  return data as Skill;
}

export async function listProfileSkills(profileId?: string) {
  let query = client().from("profile_skills").select("profile_id, skill_id");
  if (profileId) query = query.eq("profile_id", profileId);
  const { data, error } = await query;
  throwIfError(error);
  return (data ?? []) as ProfileSkill[];
}

export async function toggleMySkill(profileId: string, skillId: string, enabled: boolean) {
  if (enabled) {
    const { error } = await client()
      .from("profile_skills")
      .upsert({ profile_id: profileId, skill_id: skillId }, { onConflict: "profile_id,skill_id" });
    throwIfError(error);
    return;
  }

  const { error } = await client()
    .from("profile_skills")
    .delete()
    .eq("profile_id", profileId)
    .eq("skill_id", skillId);
  throwIfError(error);
}

export async function listAvailability(profileId?: string) {
  let query = client()
    .from("availability_slots")
    .select("id, profile_id, weekday, starts_at, ends_at, schedule_period_id, work_mode")
    .order("weekday")
    .order("starts_at");
  if (profileId) query = query.eq("profile_id", profileId);
  const { data, error } = await query;
  throwIfError(error);

  return ((data ?? []) as Omit<AvailabilitySlot, "periodo">[]).map((slot) => ({
    ...slot,
    periodo: slot.schedule_period_id,
  }));
}

export async function saveProfileAvailability(
  profileId: string,
  slots: Array<{ weekday: number; periodo: PeriodoId; workMode: WorkMode }>,
) {
  const rows = slots.map((slot) => ({
    weekday: slot.weekday,
    schedule_period_id: slot.periodo,
    work_mode: slot.workMode,
  }));

  const { error } = await client().rpc("replace_profile_availability", {
    p_profile_id: profileId,
    p_slots: rows,
  });
  throwIfError(error);
}

export async function deleteAvailabilitySlot(slotId: string) {
  const all = await listAvailability();
  const target = all.find((slot) => slot.id === slotId);
  if (!target) return;
  await saveProfileAvailability(target.profile_id, all
    .filter((slot) => slot.profile_id === target.profile_id && slot.id !== slotId)
    .map((slot) => ({ weekday: slot.weekday, periodo: slot.periodo, workMode: slot.work_mode })));
}

const equipmentSelect =
  "id, name, model, location, status, notes, type_id, asset_tag, photo_url, created_at, updated_at, type:equipment_types(id, name, name_en, name_es, uses_material, is_active)";

export async function listEquipment() {
  const { data, error } = await client().from("equipment").select(equipmentSelect).order("name");
  throwIfError(error);
  return (data ?? []) as unknown as Equipment[];
}

export type EquipmentInput = {
  name: string;
  model: string | null;
  location: string | null;
  status: EquipmentStatus;
  notes: string | null;
  type_id: string;
  asset_tag: string | null;
};

export async function createEquipment(params: EquipmentInput) {
  const { data, error } = await client().from("equipment").insert(params).select(equipmentSelect).single();
  throwIfError(error);
  return data as unknown as Equipment;
}

export async function updateEquipment(id: string, params: EquipmentInput) {
  const { data, error } = await client().from("equipment").update(params).eq("id", id).select(equipmentSelect).single();
  throwIfError(error);
  return data as unknown as Equipment;
}

// Foto do card: sobe a imagem (já reduzida) na pasta do equipamento, aponta `equipment.photo_url` para ela e apaga a anterior.
// Sem `blob`, só remove a foto atual.
export async function setEquipmentPhoto(equipmentId: string, blob: Blob | null, previousUrl: string | null) {
  const bucket = client().storage.from("equipment-photos");
  let url: string | null = null;
  let path: string | null = null;
  if (blob) {
    path = `${equipmentId}/${crypto.randomUUID()}.jpg`;
    const { error: uploadError } = await bucket.upload(path, blob, { contentType: "image/jpeg" });
    throwIfError(uploadError);
    url = bucket.getPublicUrl(path).data.publicUrl;
  }
  const { error } = await client().from("equipment").update({ photo_url: url }).eq("id", equipmentId);
  if (error) {
    if (path) await bucket.remove([path]);
    throwIfError(error);
  }
  const marker = "/equipment-photos/";
  const oldPath = previousUrl && previousUrl.includes(marker) ? decodeURIComponent(previousUrl.split(marker)[1].split("?")[0]) : null;
  if (oldPath) await bucket.remove([oldPath]);
  return url;
}

export async function listEquipmentTypes() {
  const { data, error } = await client()
    .from("equipment_types")
    .select("id, name, name_en, name_es, uses_material, is_active")
    .eq("is_active", true)
    .order("name");
  throwIfError(error);
  return (data ?? []) as EquipmentType[];
}

export async function createEquipmentType(params: { name: string; name_en?: string | null; name_es?: string | null; uses_material: boolean }) {
  const { data, error } = await client()
    .from("equipment_types")
    .insert(params)
    .select("id, name, name_en, name_es, uses_material, is_active")
    .single();
  throwIfError(error);
  return data as EquipmentType;
}

export async function listMaterials() {
  const { data, error } = await client()
    .from("materials")
    .select("id, name, description, is_active, cooldown_minutes")
    .eq("is_active", true)
    .order("name");
  throwIfError(error);
  return (data ?? []) as Material[];
}

export async function createMaterial(params: {
  name: string;
  description: string | null;
  category?: MaterialCategory;
  unit?: MaterialUnit;
}) {
  const { data, error } = await client()
    .from("materials")
    .insert({ ...params, is_active: true })
    .select("id, name, description, is_active, cooldown_minutes")
    .single();
  throwIfError(error);
  return data as Material;
}

const catalogMaterialSelect = "id, name, description, is_active, category, unit, cooldown_minutes";

// Catálogo completo (inclui arquivados), para a aba Materiais do Inventário.
export async function listCatalogMaterials() {
  const { data, error } = await client().from("materials").select(catalogMaterialSelect).order("name");
  throwIfError(error);
  return (data ?? []) as CatalogMaterial[];
}

export async function createCatalogMaterial(params: {
  name: string;
  description: string | null;
  category: MaterialCategory;
  unit: MaterialUnit;
  cooldown_minutes?: number;
}) {
  const { data, error } = await client()
    .from("materials")
    .insert({ ...params, is_active: true })
    .select(catalogMaterialSelect)
    .single();
  throwIfError(error);
  return data as CatalogMaterial;
}

export async function updateCatalogMaterial(
  id: string,
  params: { name: string; description: string | null; category: MaterialCategory; unit: MaterialUnit; is_active: boolean; cooldown_minutes: number },
) {
  const { error } = await client().from("materials").update(params).eq("id", id);
  throwIfError(error);
}

// ---------------------------------------------------------------------------
// Inventário: rolos
// ---------------------------------------------------------------------------

const spoolSelect = [
  "id",
  "material_id",
  "color_name",
  "color_hex",
  "manufacturer",
  "diameter_mm",
  "lot_number",
  "initial_amount",
  "current_amount",
  "status",
  "project_id",
  "storage_location",
  "opened_on",
  "last_dried_on",
  "notes",
  "material:materials(name, unit)",
  "project:projects(name)",
].join(", ");

type SpoolRow = Omit<MaterialSpool, "material_name" | "unit" | "project_name" | "initial_amount" | "current_amount" | "diameter_mm"> & {
  initial_amount: number | string;
  current_amount: number | string;
  diameter_mm: number | string | null;
  material: { name: string; unit: MaterialUnit } | null;
  project: { name: string } | null;
};

function mapSpool(row: SpoolRow): MaterialSpool {
  const { material, project, ...spool } = row;
  return {
    ...spool,
    initial_amount: Number(row.initial_amount),
    current_amount: Number(row.current_amount),
    diameter_mm: row.diameter_mm === null ? null : Number(row.diameter_mm),
    material_name: material?.name ?? "",
    unit: material?.unit ?? "g",
    project_name: project?.name ?? null,
  };
}

export async function listSpools() {
  const { data, error } = await client().from("material_spools").select(spoolSelect).order("created_at", { ascending: false });
  throwIfError(error);
  return ((data ?? []) as unknown as SpoolRow[]).map(mapSpool);
}

export type SpoolInput = {
  material_id: string;
  color_name: string;
  color_hex: string | null;
  manufacturer: string | null;
  diameter_mm: number | null;
  lot_number: string | null;
  initial_amount: number;
  current_amount: number;
  status?: SpoolStatus;
  project_id: string | null;
  storage_location: string | null;
  opened_on: string | null;
  last_dried_on: string | null;
  notes: string | null;
};

export async function createSpool(params: SpoolInput) {
  const { error } = await client().from("material_spools").insert(params);
  throwIfError(error);
}

export async function updateSpool(id: string, params: Partial<SpoolInput>) {
  const { error } = await client().from("material_spools").update(params).eq("id", id);
  throwIfError(error);
}

// Registra quanto da impressão saiu do rolo (e abate do saldo). Reenviar corrige o valor.
export async function recordBookingUsage(bookingId: string, amount: number) {
  const { error } = await client().rpc("record_booking_usage", { p_booking_id: bookingId, p_amount: amount });
  throwIfError(error);
}

// Consumo por material nas impressões de um projeto (soma do que foi abatido dos rolos).
export async function listProjectConsumption(projectId: string) {
  const { data, error } = await client()
    .from("equipment_bookings")
    .select("consumed_amount, material:materials(name, unit)")
    .eq("project_id", projectId)
    .not("consumed_amount", "is", null);
  throwIfError(error);
  const totals = new Map<string, { name: string; unit: MaterialUnit; total: number }>();
  for (const row of (data ?? []) as unknown as Array<{ consumed_amount: number | string; material: { name: string; unit: MaterialUnit } | null }>) {
    if (!row.material) continue;
    const key = `${row.material.name}|${row.material.unit}`;
    const current = totals.get(key) ?? { name: row.material.name, unit: row.material.unit, total: 0 };
    current.total += Number(row.consumed_amount);
    totals.set(key, current);
  }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, getLocale()));
}

export async function listEquipmentMaterials() {
  const { data, error } = await client()
    .from("equipment_materials")
    .select("equipment_id, material_id");
  throwIfError(error);
  return (data ?? []) as EquipmentMaterial[];
}

export async function setEquipmentMaterials(equipmentId: string, materialIds: string[]) {
  const { error } = await client().rpc("replace_equipment_materials", {
    p_equipment_id: equipmentId,
    p_material_ids: materialIds,
  });
  throwIfError(error);
}

export async function listBookings() {
  const { data, error } = await client()
    .from("equipment_bookings")
    .select(`
      id, equipment_id, profile_id, material_id, spool_id, consumed_amount, project_id, project_name, starts_at, ends_at,
      estimated_duration_minutes, status, notes, cancelled_at, cancelled_by,
      rejected_reason, rejected_at, rejected_by, approved_at, approved_by, failure_reason, failure_notes, retry_of,
      print_minutes, setup_minutes, buffer_minutes, cooldown_minutes, pickup_location,
      release_kind, released_by, released_at, result_confirmed_at, expected_free_at, cancel_reason,
      equipment:equipment!equipment_bookings_equipment_id_fkey(id, name, model, location, status, notes, type_id, asset_tag, created_at, updated_at, type:equipment_types(id, name, name_en, name_es, uses_material, is_active)),
      material:materials!equipment_bookings_material_id_fkey(id, name, description, is_active, cooldown_minutes),
      approved_by_profile:profiles!equipment_bookings_approved_by_fkey(full_name),
      rejected_by_profile:profiles!equipment_bookings_rejected_by_fkey(full_name),
      cancelled_by_profile:profiles!equipment_bookings_cancelled_by_fkey(full_name),
      profile:profiles!equipment_bookings_profile_id_fkey(id, full_name, email, role, academic_affiliation, funding_grants:profile_funding_grants(agency, agency_other, grant_name, weekly_hours, monthly_value, project_id, start_date, end_date, process_number), weekly_workload_hours, lattes_url, nationality_country_code, phone, bio, is_active, requires_booking_approval, is_maintainer, is_manager, avatar_url, created_at, updated_at)
    `)
    .order("starts_at");
  throwIfError(error);

  return ((data ?? []) as unknown as Array<Record<string, unknown> & { profile?: Omit<PublicProfile, "first_name" | "last_name"> | null }>).map(
    (booking) => ({ ...booking, profile: booking.profile ? mapPublicProfile(booking.profile) : null }),
  ) as unknown as EquipmentBooking[];
}

export async function listDedications() {
  const { data, error } = await client()
    .from("equipment_dedications")
    .select("id, equipment_id, project_id, project_name, starts_on, ends_on")
    .order("starts_on");
  throwIfError(error);
  return (data ?? []) as EquipmentDedication[];
}

export async function saveDedication(params: { id: string | null; equipmentId: string; projectId: string; startsOn: string; endsOn: string }) {
  const row = { equipment_id: params.equipmentId, project_id: params.projectId, starts_on: params.startsOn, ends_on: params.endsOn };
  const table = client().from("equipment_dedications");
  const { error } = params.id ? await table.update(row).eq("id", params.id) : await table.insert(row);
  throwIfError(error);
}

export async function deleteDedication(id: string) {
  const { error } = await client().from("equipment_dedications").delete().eq("id", id);
  throwIfError(error);
}

export async function listMaintenanceBlocks() {
  const { data, error } = await client()
    .from("maintenance_blocks")
    .select("id, equipment_id, created_by, starts_at, ends_at, reason, notes, created_at, updated_at")
    .order("starts_at");
  throwIfError(error);
  return (data ?? []) as MaintenanceBlock[];
}

export async function createMaintenanceBlock(params: { equipmentId: string; startsAt: string; endsAt: string; reason: string; notes: string }) {
  const { data, error } = await client().rpc("create_maintenance_block", {
    p_equipment_id: params.equipmentId,
    p_starts_at: params.startsAt,
    p_ends_at: params.endsAt,
    p_reason: params.reason.trim(),
    p_notes: params.notes.trim() || undefined,
  });
  throwIfError(error);
  return data as MaintenanceBlock;
}

// Impressora: a duração é o tempo ocupado e `time` traz o detalhamento. Pontos do mesmo formulário.
export type BookingTimeParams = { print: number; setup: number; buffer: number; cooldown: number };

export async function createBooking(params: {
  equipmentId: string;
  materialId?: string | null;
  spoolId?: string | null;
  projectId: string;
  startsAt: string;
  durationMinutes: number;
  notes?: string | null;
  time?: BookingTimeParams | null;
  pickupLocation?: string | null;
}) {
  const { data, error } = await client().rpc("create_booking", {
    p_equipment_id: params.equipmentId,
    p_material_id: params.materialId ?? undefined,
    p_spool_id: params.spoolId ?? undefined,
    p_project_id: params.projectId,
    p_starts_at: params.startsAt,
    p_estimated_duration_minutes: params.durationMinutes,
    p_notes: params.notes ?? undefined,
    ...bookingTimeArgs(params),
  });
  throwIfError(error);
  return data as EquipmentBooking;
}

function bookingTimeArgs(params: { time?: BookingTimeParams | null; pickupLocation?: string | null }) {
  return {
    p_print_minutes: params.time?.print ?? undefined,
    p_setup_minutes: params.time?.setup ?? undefined,
    p_buffer_minutes: params.time?.buffer ?? undefined,
    p_cooldown_minutes: params.time?.cooldown ?? undefined,
    p_pickup_location: params.pickupLocation ?? undefined,
  };
}

export async function updateBooking(
  bookingId: string,
  params: {
    equipmentId: string;
    materialId?: string | null;
    spoolId?: string | null;
    projectId: string;
    startsAt: string;
    durationMinutes: number;
    notes?: string | null;
    time?: BookingTimeParams | null;
    pickupLocation?: string | null;
  },
) {
  const { data, error } = await client().rpc("update_booking", {
    p_booking_id: bookingId,
    p_equipment_id: params.equipmentId,
    p_material_id: params.materialId ?? undefined,
    p_spool_id: params.spoolId ?? undefined,
    p_project_id: params.projectId,
    p_starts_at: params.startsAt,
    p_estimated_duration_minutes: params.durationMinutes,
    p_notes: params.notes ?? undefined,
    ...bookingTimeArgs(params),
  });
  throwIfError(error);
  return data as EquipmentBooking;
}

export async function setBookingStatus(bookingId: string, status: EquipmentBooking["status"]) {
  const { data, error } = await client().rpc("set_booking_status", {
    p_booking_id: bookingId,
    p_status: status,
  });
  throwIfError(error);
  return data as EquipmentBooking;
}

export async function reportBookingFailure(bookingId: string, reason: FailureReason, notes: string | null) {
  const { error } = await client().rpc("report_booking_failure", {
    p_booking_id: bookingId,
    p_reason: reason,
    p_notes: notes ?? undefined,
  });
  throwIfError(error);
}

export async function extendBooking(bookingId: string, extraMinutes: number) {
  const { error } = await client().rpc("extend_booking", { p_booking_id: bookingId, p_extra_minutes: extraMinutes });
  throwIfError(error);
}

// Guarda só os campos lidos do arquivo fatiado; falhar aqui não impede a reserva.
export async function setBookingFileInfo(bookingId: string, info: BookingFileInfo) {
  const { error } = await client().rpc("set_booking_file_info", { p_booking_id: bookingId, p_file_info: info });
  throwIfError(error);
}

// "Está livre" ou "Retirei a peça": libera a máquina e começa a reserva de quem esperava.
export async function releaseMachine(bookingId: string, kind: "free" | "picked_up") {
  const { error } = await client().rpc("release_machine", { p_booking_id: bookingId, p_kind: kind });
  throwIfError(error);
}

// Nova previsão de quando a máquina fica livre; nulo limpa o aviso.
export async function reportBookingDelay(bookingId: string, expectedFreeAt: string | null) {
  const { error } = await client().rpc("report_booking_delay", { p_booking_id: bookingId, p_expected_free_at: expectedFreeAt as string });
  throwIfError(error);
}

// O dono completa o resultado e o local da peça de uma reserva que outra pessoa liberou.
export async function updateReleasedBooking(
  bookingId: string,
  result: { status: "completed" | "failed"; failureReason?: FailureReason | null; failureNotes?: string | null; pickupLocation?: string | null },
) {
  const { error } = await client().rpc("update_released_booking", {
    p_booking_id: bookingId,
    p_status: result.status,
    p_failure_reason: result.failureReason ?? undefined,
    p_failure_notes: result.failureNotes ?? undefined,
    p_pickup_location: result.pickupLocation ?? undefined,
  });
  throwIfError(error);
}

export async function linkBookingRetry(bookingId: string, failedBookingId: string) {
  const { error } = await client().rpc("link_booking_retry", { p_booking_id: bookingId, p_failed_booking_id: failedBookingId });
  throwIfError(error);
}

export async function cancelBooking(bookingId: string) {
  const { data, error } = await client().rpc("cancel_booking", {
    p_booking_id: bookingId,
  });
  throwIfError(error);
  return data as EquipmentBooking;
}

export async function rejectBooking(bookingId: string, reason: string | null) {
  const { data, error } = await client().rpc("reject_booking", {
    p_booking_id: bookingId,
    p_reason: reason ?? undefined,
  });
  throwIfError(error);
  return data as EquipmentBooking;
}

// Reservas de um equipamento que ainda ocupam horário (pendentes, aprovadas ou em andamento), para avisar
// do conflito antes de bloquear para manutenção.
export async function listActiveBookingsForEquipment(equipmentId: string) {
  const { data, error } = await client()
    .from("equipment_bookings")
    .select("id, project_name, starts_at, ends_at, status, profile:profiles!equipment_bookings_profile_id_fkey(full_name)")
    .eq("equipment_id", equipmentId)
    .in("status", ["pending", "approved", "in_progress"])
    .gt("ends_at", new Date().toISOString())
    .order("starts_at");
  throwIfError(error);
  return ((data ?? []) as unknown as Array<{
    id: string;
    project_name: string;
    starts_at: string;
    ends_at: string;
    status: string;
    profile: { full_name: string } | null;
  }>).map((row) => ({
    id: row.id,
    project_name: row.project_name,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    status: row.status,
    person: row.profile?.full_name ?? null,
  }));
}

export type MaintenanceEpisodeRow = {
  id: string;
  equipment_id: string;
  reason: string;
  notes: string | null;
  expected_return_on: string | null;
  started_at: string;
  ended_at: string | null;
  resolution_notes: string | null;
  started_by_profile: { full_name: string } | null;
  ended_by_profile: { full_name: string } | null;
};

// Histórico completo de manutenção (episódios abertos e encerrados), do mais recente ao mais antigo.
export async function listMaintenanceEpisodes() {
  const { data, error } = await client()
    .from("equipment_maintenance")
    .select(
      "id, equipment_id, reason, notes, expected_return_on, started_at, ended_at, resolution_notes, started_by_profile:profiles!equipment_maintenance_started_by_fkey(full_name), ended_by_profile:profiles!equipment_maintenance_ended_by_fkey(full_name)",
    )
    .order("started_at", { ascending: false });
  throwIfError(error);
  return ((data ?? []) as unknown as MaintenanceEpisodeRow[]).map((row) => ({
    id: row.id,
    equipment_id: row.equipment_id,
    reason: row.reason,
    notes: row.notes,
    expected_return_on: row.expected_return_on,
    started_at: row.started_at,
    started_by_name: row.started_by_profile?.full_name ?? null,
    ended_at: row.ended_at,
    ended_by_name: row.ended_by_profile?.full_name ?? null,
    resolution_notes: row.resolution_notes,
  }));
}

export async function startEquipmentMaintenance(params: {
  equipmentId: string;
  reason: string;
  notes?: string | null;
  expectedReturnOn?: string | null;
  cancelBookings?: boolean;
}) {
  const { error } = await client().rpc("start_equipment_maintenance", {
    p_equipment_id: params.equipmentId,
    p_reason: params.reason,
    p_notes: params.notes ?? undefined,
    p_expected_return_on: params.expectedReturnOn ?? undefined,
    p_cancel_bookings: params.cancelBookings ?? false,
  });
  throwIfError(error);
}

export async function endEquipmentMaintenance(equipmentId: string, notes?: string | null) {
  const { error } = await client().rpc("end_equipment_maintenance", {
    p_equipment_id: equipmentId,
    p_notes: notes ?? undefined,
  });
  throwIfError(error);
}

// ---------------------------------------------------------------------------
// Projetos, membros e fomento
// ---------------------------------------------------------------------------

const projectSelect = [
  "id",
  "name",
  "description",
  "status",
  "kind",
  "starts_on",
  "ends_on",
  "created_at",
  "updated_at",
  "members:project_members(profile_id, profile:profiles!project_members_profile_id_fkey(full_name, avatar_url))",
  "funding:project_funding(agency_id, process_number, grant_name, starts_on, ends_on, agency:funding_agencies(acronym), items:project_funding_items(category, description, amount))",
].join(", ");

type ProjectRow = Omit<Project, "members" | "funding"> & {
  members: Array<{ profile_id: string; profile: { full_name: string; avatar_url: string | null } | null }>;
  funding: Array<
    Omit<ProjectFunding, "agency_acronym" | "items"> & {
      agency: { acronym: string } | null;
      items: Array<{ category: FundingCategory; description: string | null; amount: number | string }>;
    }
  >;
};

function mapProject(row: ProjectRow): Project {
  return {
    ...row,
    members: (row.members ?? [])
      .map((member) => ({
        profile_id: member.profile_id,
        full_name: member.profile?.full_name ?? "",
        avatar_url: member.profile?.avatar_url ?? null,
      }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, getLocale())),
    funding: (row.funding ?? []).map((funding) => ({
      agency_id: funding.agency_id,
      agency_acronym: funding.agency?.acronym ?? "",
      process_number: funding.process_number,
      grant_name: funding.grant_name,
      starts_on: funding.starts_on,
      ends_on: funding.ends_on,
      items: (funding.items ?? []).map((item) => ({
        category: item.category,
        description: item.description,
        amount: Number(item.amount),
      })),
    })),
  };
}

export async function listProjects() {
  const { data, error } = await client().from("projects").select(projectSelect).order("name");
  throwIfError(error);
  return ((data ?? []) as unknown as ProjectRow[]).map(mapProject);
}

export async function getProject(id: string) {
  const { data, error } = await client().from("projects").select(projectSelect).eq("id", id).maybeSingle();
  throwIfError(error);
  return data ? mapProject(data as unknown as ProjectRow) : null;
}

export type ProjectInput = {
  name: string;
  description: string | null;
  status: ProjectStatus;
  kind: ProjectKind | null;
  starts_on: string | null;
  ends_on: string | null;
};

export async function createProject(params: ProjectInput) {
  const { data, error } = await client().from("projects").insert(params).select("id").single();
  throwIfError(error);
  return (data as { id: string }).id;
}

export async function updateProject(id: string, params: ProjectInput) {
  const { error } = await client().from("projects").update(params).eq("id", id);
  throwIfError(error);
}

export async function replaceProjectMembers(projectId: string, profileIds: string[]) {
  const { error } = await client().rpc("replace_project_members", {
    p_project_id: projectId,
    p_profile_ids: profileIds,
  });
  throwIfError(error);
}

export type ProjectFundingInput = {
  agency_id: string;
  process_number: string | null;
  grant_name: string | null;
  starts_on: string | null;
  ends_on: string | null;
  items: Array<{ category: FundingCategory; description: string | null; amount: number }>;
};

export async function replaceProjectFunding(projectId: string, funding: ProjectFundingInput[]) {
  const { error } = await client().rpc("replace_project_funding", {
    p_project_id: projectId,
    p_funding: funding,
  });
  throwIfError(error);
}

export async function listFundingAgencies() {
  const { data, error } = await client()
    .from("funding_agencies")
    .select("id, acronym, name, is_active")
    .eq("is_active", true)
    .order("acronym");
  throwIfError(error);
  return (data ?? []) as FundingAgencyRecord[];
}

export async function createFundingAgency(params: { acronym: string; name: string | null }) {
  const { data, error } = await client()
    .from("funding_agencies")
    .insert(params)
    .select("id, acronym, name, is_active")
    .single();
  throwIfError(error);
  return data as FundingAgencyRecord;
}

// ---------------------------------------------------------------------------
// Tarefas dos projetos (kanban)
// ---------------------------------------------------------------------------

const taskSelect = [
  "id",
  "project_id",
  "title",
  "description",
  "status",
  "priority",
  "position",
  "due_on",
  "created_by",
  "archived_at",
  "created_at",
  "completed_at",
  "work_seconds",
  "review_seconds",
  "running:project_task_time_entries(profile_id, phase, started_at, carried_seconds, profile:profiles!project_task_time_entries_profile_fkey(full_name, avatar_url))",
  "project:projects(name)",
  "checklist:project_task_checklist_items(id, title, done, position)",
  "comments:project_task_comments(count)",
  "attachments:project_task_attachments(count)",
  "creator:profiles!project_tasks_created_by_fkey(full_name)",
  "assignees:project_task_assignees(profile_id, assigned_by, assigner:profiles!project_task_assignees_assigned_by_fkey(full_name), profile:profiles!project_task_assignees_profile_id_fkey(full_name, avatar_url))",
].join(", ");

type RunningRow = { profile_id: string; phase: "work" | "review"; started_at: string; carried_seconds: number; profile: { full_name: string; avatar_url: string | null } | null };

type TaskRow = Omit<ProjectTask, "project_name" | "assignees" | "running" | "comment_count" | "attachment_count" | "created_by_name"> & {
  project: { name: string } | null;
  comments: Array<{ count: number }> | null;
  attachments: Array<{ count: number }> | null;
  creator: { full_name: string } | null;
  running: RunningRow[] | null;
  assignees: Array<{
    profile_id: string;
    assigned_by: string | null;
    assigner: { full_name: string } | null;
    profile: { full_name: string; avatar_url: string | null } | null;
  }>;
};

function mapTask(row: TaskRow): ProjectTask {
  const { project, assignees, running, comments, attachments, creator, ...task } = row;
  return {
    ...task,
    comment_count: comments?.[0]?.count ?? 0,
    attachment_count: attachments?.[0]?.count ?? 0,
    created_by_name: creator?.full_name ?? null,
    running: (running ?? []).map((timer) => ({
      profile_id: timer.profile_id,
      phase: timer.phase,
      started_at: timer.started_at,
      carried_seconds: timer.carried_seconds,
      full_name: timer.profile?.full_name ?? "",
      avatar_url: timer.profile?.avatar_url ?? null,
    })),
    checklist: [...(task.checklist ?? [])].sort((a, b) => a.position - b.position),
    project_name: project?.name ?? null,
    assignees: (assignees ?? [])
      .map((assignee) => ({
        profile_id: assignee.profile_id,
        full_name: assignee.profile?.full_name ?? "",
        avatar_url: assignee.profile?.avatar_url ?? null,
        assigned_by: assignee.assigned_by,
        assigned_by_name: assignee.assigner?.full_name ?? null,
      }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, getLocale())),
  };
}

export async function listProjectTasks(projectId: string) {
  const { data, error } = await client().from("project_tasks").select(taskSelect).eq("project_id", projectId).is("running.ended_at", null);
  throwIfError(error);
  return ((data ?? []) as unknown as TaskRow[]).map(mapTask);
}

// Todas as tarefas que a pessoa pode ver (coordenador: todas; pesquisador: as dos seus projetos).
export async function listVisibleTasks() {
  const { data, error } = await client().from("project_tasks").select(taskSelect).is("running.ended_at", null);
  throwIfError(error);
  return ((data ?? []) as unknown as TaskRow[]).map(mapTask);
}

// Tarefas em que a pessoa é responsável, de todos os projetos.
export async function listMyTasks(profileId: string) {
  const { data, error } = await client()
    .from("project_tasks")
    .select(`${taskSelect}, mine:project_task_assignees!inner(profile_id)`)
    .eq("mine.profile_id", profileId)
    .is("running.ended_at", null);
  throwIfError(error);
  return ((data ?? []) as unknown as TaskRow[]).map(mapTask);
}

// Tarefas da pessoa ainda não concluídas nem arquivadas que são urgentes ou vencem até a data informada.
export async function listMyPendingTasks(profileId: string, until: string) {
  const { data, error } = await client()
    .from("project_tasks")
    .select("due_on, priority, project:projects!inner(status), mine:project_task_assignees!inner(profile_id)")
    .eq("mine.profile_id", profileId)
    .neq("status", "done")
    .is("archived_at", null)
    .or(`due_on.lte.${until},priority.eq.urgent`)
    .limit(500);
  throwIfError(error);
  return ((data ?? []) as unknown as Array<{ due_on: string | null; priority: TaskPriority; project: { status: ProjectStatus } }>).map((row) => ({
    due_on: row.due_on,
    priority: row.priority,
    project_status: row.project.status,
  }));
}

export type TaskInput = {
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  due_on: string | null;
};

export async function createProjectTask(projectId: string, params: TaskInput) {
  const { data, error } = await client()
    .from("project_tasks")
    .insert({ project_id: projectId, ...params })
    .select("id")
    .single();
  throwIfError(error);
  return (data as { id: string }).id;
}

export async function updateProjectTask(id: string, params: Partial<TaskInput>) {
  const { error } = await client().from("project_tasks").update(params).eq("id", id);
  throwIfError(error);
}

// Arquiva (ou desarquiva) a tarefa: ela sai do quadro mas continua guardada.
export async function archiveProjectTask(id: string, archived: boolean) {
  const { error } = await client()
    .from("project_tasks")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  throwIfError(error);
}

export async function deleteProjectTask(id: string) {
  // Os arquivos anexados ficam no bucket: guarda os caminhos antes de a tarefa (e as linhas dos anexos) sumir.
  const { data: anexos } = await client().from("project_task_attachments").select("storage_path").eq("task_id", id).in("kind", ["image", "pdf"]);
  const { error } = await client().from("project_tasks").delete().eq("id", id);
  throwIfError(error);
  const caminhos = ((anexos ?? []) as Array<{ storage_path: string | null }>).flatMap((item) => (item.storage_path ? [item.storage_path] : []));
  // Melhor esforço: se a limpeza falhar, a tarefa já foi apagada e o arquivo fica sem uso.
  if (caminhos.length > 0) await client().storage.from("task-attachments").remove(caminhos);
}

// ---------------------------------------------------------------------------
// Anexos, reservas e compras ligados à tarefa
// ---------------------------------------------------------------------------

export async function listTaskAttachments(taskId: string): Promise<TaskAttachment[]> {
  const { data, error } = await client()
    .from("project_task_attachments")
    .select("id, task_id, kind, title, url, storage_path, created_by, created_at, author:profiles!project_task_attachments_created_by_fkey(full_name)")
    .eq("task_id", taskId)
    .order("created_at");
  throwIfError(error);
  return ((data ?? []) as unknown as Array<Omit<TaskAttachment, "created_by_name"> & { author: { full_name: string } | null }>).map(({ author, ...item }) => ({
    ...item,
    created_by_name: author?.full_name ?? null,
  }));
}

export async function addTaskLink(taskId: string, projectId: string, url: string, title: string | null) {
  const { error } = await client()
    .from("project_task_attachments")
    .insert({ task_id: taskId, project_id: projectId, kind: "link", url, title: title?.trim() || null });
  throwIfError(error);
}

// A imagem (já reduzida) sobe na pasta da tarefa; se a linha do anexo não puder ser criada, o arquivo é removido.
export async function addTaskImage(taskId: string, projectId: string, blob: Blob, title: string | null) {
  const path = `${taskId}/${crypto.randomUUID()}.jpg`;
  const { error: uploadError } = await client().storage.from("task-attachments").upload(path, blob, { contentType: "image/jpeg" });
  throwIfError(uploadError);
  const { error } = await client()
    .from("project_task_attachments")
    .insert({ task_id: taskId, project_id: projectId, kind: "image", storage_path: path, title: title?.trim() || null });
  if (error) {
    await client().storage.from("task-attachments").remove([path]);
    throwIfError(error);
  }
}

// PDF anexado (até 10 MB): o nome original, sem a extensão, vira o título.
export async function addTaskPdf(taskId: string, projectId: string, file: File) {
  const path = `${taskId}/${crypto.randomUUID()}.pdf`;
  const { error: uploadError } = await client().storage.from("task-attachments").upload(path, file, { contentType: "application/pdf" });
  throwIfError(uploadError);
  const title = file.name.replace(/\.pdf$/i, "").slice(0, 120) || null;
  const { error } = await client().from("project_task_attachments").insert({ task_id: taskId, project_id: projectId, kind: "pdf", storage_path: path, title });
  if (error) {
    await client().storage.from("task-attachments").remove([path]);
    throwIfError(error);
  }
}

// Endereço temporário (1 hora) de um anexo, para abrir o PDF.
export async function getTaskAttachmentUrl(path: string) {
  const { data, error } = await client().storage.from("task-attachments").createSignedUrl(path, 3600);
  throwIfError(error);
  return data?.signedUrl ?? "";
}

export async function deleteTaskAttachment(attachment: Pick<TaskAttachment, "id" | "storage_path">) {
  const { error } = await client().from("project_task_attachments").delete().eq("id", attachment.id);
  throwIfError(error);
  if (attachment.storage_path) await client().storage.from("task-attachments").remove([attachment.storage_path]);
}

export async function getTaskAttachmentUrls(paths: string[]) {
  const urls: Record<string, string> = {};
  if (paths.length === 0) return urls;
  const { data, error } = await client().storage.from("task-attachments").createSignedUrls(paths, 3600);
  throwIfError(error);
  for (const item of data ?? []) if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
  return urls;
}

export async function listTaskBookings(taskId: string): Promise<TaskBookingSummary[]> {
  const { data, error } = await client()
    .from("equipment_bookings")
    .select("id, starts_at, ends_at, status, equipment:equipment!equipment_bookings_equipment_id_fkey(name), profile:profiles!equipment_bookings_profile_id_fkey(full_name)")
    .eq("task_id", taskId)
    .order("starts_at");
  throwIfError(error);
  return ((data ?? []) as unknown as Array<{ id: string; starts_at: string; ends_at: string; status: string; equipment: { name: string } | null; profile: { full_name: string } | null }>).map((row) => ({
    id: row.id,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    status: row.status,
    equipment_name: row.equipment?.name ?? "",
    person_name: row.profile?.full_name ?? "",
  }));
}

export async function listTaskPurchases(taskId: string): Promise<TaskPurchaseSummary[]> {
  const { data, error } = await client()
    .from("purchase_requests")
    .select("id, item, quantity, estimated_amount, status, created_at, requester:profiles!purchase_requests_requested_by_fkey(full_name)")
    .eq("task_id", taskId)
    .order("created_at");
  throwIfError(error);
  return ((data ?? []) as unknown as Array<{ id: string; item: string; quantity: number; estimated_amount: number | string; status: string; created_at: string; requester: { full_name: string } | null }>).map((row) => ({
    id: row.id,
    item: row.item,
    quantity: row.quantity,
    estimated_amount: Number(row.estimated_amount),
    status: row.status,
    created_at: row.created_at,
    person_name: row.requester?.full_name ?? "",
  }));
}

// Liga (ou desliga, com null) uma reserva a uma tarefa do mesmo projeto.
export async function setBookingTask(bookingId: string, taskId: string | null) {
  const { error } = await client().rpc("set_booking_task", { p_booking_id: bookingId, p_task_id: taskId as string });
  throwIfError(error);
}

// Coloca a tarefa na coluna `status`, antes de `beforeId` (null = no fim), e renumera a coluna no banco.
export async function moveProjectTask(taskId: string, status: TaskStatus) {
  const { error } = await client().rpc("move_project_task", { p_task_id: taskId, p_status: status });
  throwIfError(error);
}

// A ordem manual que a pessoa montou nos quadros (cada um vê só a própria).
export async function listMyTaskOrder(profileId: string): Promise<PersonalOrder> {
  const { data, error } = await client().from("task_board_orders").select("status, task_ids").eq("profile_id", profileId);
  throwIfError(error);
  return Object.fromEntries((data ?? []).map((row) => [row.status, row.task_ids])) as PersonalOrder;
}

// Só `task_ids` pode ser alterado (grant de coluna), então atualiza e, se ainda não havia linha, cria.
export async function saveMyTaskOrder(profileId: string, status: TaskStatus, taskIds: string[]) {
  const { data, error } = await client()
    .from("task_board_orders")
    .update({ task_ids: taskIds })
    .eq("profile_id", profileId)
    .eq("status", status)
    .select("status");
  throwIfError(error);
  if (data && data.length > 0) return;
  const { error: insertError } = await client().from("task_board_orders").insert({ profile_id: profileId, status, task_ids: taskIds });
  throwIfError(insertError);
}

// Os meus timers ligados e as pausas automáticas que ainda esperam resposta.
export async function listMyTimerEntries(profileId: string): Promise<MyTimerEntry[]> {
  const { data, error } = await client()
    .from("project_task_time_entries")
    .select("id, task_id, project_id, started_at, ended_at, seconds, carried_seconds, auto_closed, ack_at, task:project_tasks!project_task_time_entries_task_fkey(title, status, archived_at, project:projects(name))")
    .eq("profile_id", profileId)
    .or("ended_at.is.null,and(auto_closed.is.true,ack_at.is.null)");
  throwIfError(error);
  type Row = Omit<MyTimerEntry, "task_title" | "project_name" | "can_resume"> & {
    task: { title: string; status: string; archived_at: string | null; project: { name: string } | null } | null;
  };
  return ((data ?? []) as unknown as Row[]).map(({ task, ...entry }) => ({
    ...entry,
    task_title: task?.title ?? "",
    project_name: task?.project?.name ?? "",
    can_resume: task !== null && task.status !== "done" && task.archived_at === null,
  }));
}

// Encerra no limite os meus timers vencidos; devolve quantos encerrou.
export async function closeMyExpiredTimers() {
  const { data, error } = await client().rpc("close_my_expired_timers");
  throwIfError(error);
  return Number(data ?? 0);
}

export async function answerTimerCheck(entryId: string, resume: boolean) {
  const { error } = await client().rpc("answer_timer_check", { p_entry_id: entryId, p_resume: resume });
  throwIfError(error);
}

// Pausa (false) ou retoma (true) o cronômetro da tarefa.
export async function setTaskTimer(taskId: string, running: boolean) {
  const { error } = await client().rpc("set_task_timer", { p_task_id: taskId, p_running: running });
  throwIfError(error);
}

// Trechos de tempo da tarefa, com quem os correu.
export async function listTaskTimeEntries(taskId: string): Promise<TimeEntry[]> {
  const { data, error } = await client()
    .from("project_task_time_entries")
    .select("id, profile_id, phase, started_at, ended_at, seconds, carried_seconds, auto_closed, profile:profiles!project_task_time_entries_profile_fkey(full_name, avatar_url)")
    .eq("task_id", taskId)
    .order("started_at");
  throwIfError(error);
  type Row = Omit<TimeEntry, "full_name" | "avatar_url"> & { profile: { full_name: string; avatar_url: string | null } | null };
  return ((data ?? []) as unknown as Row[]).map(({ profile, ...entry }) => ({
    ...entry,
    full_name: profile?.full_name ?? "",
    avatar_url: profile?.avatar_url ?? null,
  }));
}

// Totais fechados da tarefa (de todos); o modal usa para mostrar o tempo certo depois de um ajuste.
export async function getTaskTotals(taskId: string) {
  const { data, error } = await client().from("project_tasks").select("work_seconds, review_seconds").eq("id", taskId).single();
  throwIfError(error);
  return data as { work_seconds: number; review_seconds: number };
}

// Tempo trabalhado por pessoa e projeto no período (coordenador: todos; demais: só o próprio).
export async function getTaskTimeReport(from: Date, to: Date): Promise<TimeReportRow[]> {
  const { data, error } = await client().rpc("get_task_time_report", { p_from: from.toISOString(), p_to: to.toISOString() });
  throwIfError(error);
  return (data ?? []) as TimeReportRow[];
}

// Passa a tarefa para outro projeto (mantém só os responsáveis que também são membros do novo).
export async function moveTaskToProject(taskId: string, projectId: string) {
  const { error } = await client().rpc("move_task_to_project", { p_task_id: taskId, p_project_id: projectId });
  throwIfError(error);
}

// Comentários da tarefa, do mais antigo ao mais novo.
export async function listTaskComments(taskId: string): Promise<TaskComment[]> {
  const { data, error } = await client()
    .from("project_task_comments")
    .select("id, author_id, parent_id, body, mentions, created_at, edited_at, author:profiles!project_task_comments_author_fkey(full_name, avatar_url)")
    .eq("task_id", taskId)
    .order("created_at");
  throwIfError(error);
  type Row = Omit<TaskComment, "author_name" | "author_avatar_url"> & { author: { full_name: string; avatar_url: string | null } | null };
  return ((data ?? []) as unknown as Row[]).map(({ author, ...comment }) => ({
    ...comment,
    author_name: author?.full_name ?? "",
    author_avatar_url: author?.avatar_url ?? null,
  }));
}

export async function createTaskComment(taskId: string, projectId: string, body: string, mentions: string[], parentId: string | null = null) {
  const { error } = await client()
    .from("project_task_comments")
    .insert({ task_id: taskId, project_id: projectId, body, mentions, ...(parentId ? { parent_id: parentId } : {}) });
  throwIfError(error);
}

export async function updateTaskComment(id: string, body: string, mentions: string[]) {
  const { error } = await client().from("project_task_comments").update({ body, mentions }).eq("id", id);
  throwIfError(error);
}

export async function deleteTaskComment(id: string) {
  const { error } = await client().from("project_task_comments").delete().eq("id", id);
  throwIfError(error);
}

// Substitui a checklist da tarefa; a ordem do array vira a ordem dos itens.
export async function setTaskChecklist(taskId: string, items: Array<{ id: string; title: string; done: boolean }>) {
  const { error } = await client().rpc("set_task_checklist", { p_task_id: taskId, p_items: items });
  throwIfError(error);
}

export async function setChecklistItemDone(itemId: string, done: boolean) {
  const { error } = await client().from("project_task_checklist_items").update({ done }).eq("id", itemId);
  throwIfError(error);
}

export async function setTaskAssignees(taskId: string, profileIds: string[]) {
  const { error } = await client().rpc("set_task_assignees", { p_task_id: taskId, p_profile_ids: profileIds });
  throwIfError(error);
}

// ---------------------------------------------------------------------------
// Feedback (sugestões e erros)
// ---------------------------------------------------------------------------

export async function createFeedback(params: { kind: FeedbackKind; message: string; pagePath: string; userAgent: string; photoPaths?: string[] }) {
  const { error } = await client().from("feedback_reports").insert({
    kind: params.kind,
    message: params.message.trim(),
    page_path: params.pagePath,
    user_agent: params.userAgent,
    photo_paths: params.photoPaths ?? [],
  });
  throwIfError(error);
}

// Coordenador: tudo o que foi enviado, com quem enviou.
export async function listFeedback() {
  const { data, error } = await client()
    .from("feedback_reports")
    .select(
      "id, kind, message, page_path, photo_paths, user_agent, status, task_id, coordinator_note, created_at, author:profiles!feedback_reports_created_by_fkey(full_name, email), task:project_tasks!feedback_reports_task_id_fkey(project_id)",
    )
    .order("created_at", { ascending: false });
  throwIfError(error);
  return ((data ?? []) as unknown as Array<
    Omit<FeedbackReport, "author_name" | "author_email"> & { author: { full_name: string; email: string } | null }
  >).map(({ author, ...row }) => ({
    ...row,
    author_name: author?.full_name ?? null,
    author_email: author?.email ?? null,
  })) as FeedbackReport[];
}

// O que a própria pessoa enviou (quem trata as sugestões também enxerga as dos outros, daí o filtro).
export async function listMyFeedback(profileId: string) {
  const { data, error } = await client()
    .from("feedback_reports")
    .select("id, kind, message, status, task_id, coordinator_note, created_at")
    .eq("created_by", profileId)
    .order("created_at", { ascending: false });
  throwIfError(error);
  return (data ?? []) as MyFeedback[];
}

export async function updateFeedback(id: string, params: { status: FeedbackStatus; coordinator_note: string | null }) {
  const { error } = await client().from("feedback_reports").update(params).eq("id", id);
  throwIfError(error);
}

export async function approveFeedbackToTask(id: string, title: string, note: string) {
  const { data, error } = await client().rpc("approve_feedback_to_task", {
    p_feedback_id: id,
    p_title: title.trim(),
    p_coordinator_note: note.trim(),
  });
  throwIfError(error);
  return data;
}

export async function countPendingBookings() {
  const { count, error } = await client()
    .from("equipment_bookings")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  throwIfError(error);
  return count ?? 0;
}

export async function countNewFeedback() {
  const { count, error } = await client()
    .from("feedback_reports")
    .select("id", { count: "exact", head: true })
    .eq("status", "new");
  throwIfError(error);
  return count ?? 0;
}

// ---------------------------------------------------------------------------
// Chamados de manutenção
// ---------------------------------------------------------------------------

type MaintenanceRequestRow = Omit<MaintenanceRequest, "equipment_name" | "equipment_type_id" | "requested_by_name" | "assigned_to_name"> & {
  equipment: { name: string; type_id: string } | null;
  requester: { full_name: string } | null;
  assignee: { full_name: string } | null;
};

export async function listMaintenanceRequests() {
  const { data, error } = await client()
    .from("maintenance_requests")
    .select(
      "id, equipment_id, description, urgency, status, requested_by, assigned_to, resolution_notes, resolved_at, photo_paths, created_at, equipment:equipment!maintenance_requests_equipment_id_fkey(name, type_id), requester:profiles!maintenance_requests_requested_by_fkey(full_name), assignee:profiles!maintenance_requests_assigned_to_fkey(full_name)",
    )
    .order("created_at", { ascending: false });
  throwIfError(error);
  return ((data ?? []) as unknown as MaintenanceRequestRow[]).map(({ assignee, equipment, requester, ...row }) => ({
    ...row,
    equipment_name: equipment?.name ?? "Equipamento removido",
    equipment_type_id: equipment?.type_id ?? null,
    requested_by_name: requester?.full_name ?? null,
    assigned_to_name: assignee?.full_name ?? null,
  })) as MaintenanceRequest[];
}

export type PhotoBucket = "maintenance-photos" | "feedback-photos";

// Sobe as fotos (já redimensionadas) na pasta do autor do bucket e devolve os caminhos.
export async function uploadPhotos(bucket: PhotoBucket, blobs: Blob[]) {
  const { data: userData, error: userError } = await client().auth.getUser();
  throwIfError(userError);
  const userId = userData.user?.id;
  if (!userId) throw new Error(t("auth.errNotAuthenticated"));

  const paths: string[] = [];
  for (const blob of blobs) {
    const path = `${userId}/${crypto.randomUUID()}.jpg`;
    const { error } = await client().storage.from(bucket).upload(path, blob, { contentType: "image/jpeg" });
    throwIfError(error);
    paths.push(path);
  }
  return paths;
}

export function uploadMaintenancePhotos(blobs: Blob[]) {
  return uploadPhotos("maintenance-photos", blobs);
}

export function uploadFeedbackPhotos(blobs: Blob[]) {
  return uploadPhotos("feedback-photos", blobs);
}

// Enderecos temporarios (1 hora) para exibir as fotos de um bucket privado.
export async function getSignedPhotoUrls(bucket: PhotoBucket, paths: string[]) {
  const urls: Record<string, string> = {};
  if (paths.length === 0) return urls;
  const { data, error } = await client().storage.from(bucket).createSignedUrls(paths, 3600);
  throwIfError(error);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
  }
  return urls;
}

export function getMaintenancePhotoUrls(paths: string[]) {
  return getSignedPhotoUrls("maintenance-photos", paths);
}

export function getFeedbackPhotoUrls(paths: string[]) {
  return getSignedPhotoUrls("feedback-photos", paths);
}

export async function createMaintenanceRequest(params: {
  equipmentId: string;
  description: string;
  urgency: MaintenanceUrgency;
  photoPaths?: string[];
}) {
  const { error } = await client().from("maintenance_requests").insert({
    equipment_id: params.equipmentId,
    description: params.description.trim(),
    urgency: params.urgency,
    photo_paths: params.photoPaths ?? [],
  });
  throwIfError(error);
}

export async function setMaintenanceRequestStatus(params: {
  requestId: string;
  status: MaintenanceRequestStatus;
  resolutionNotes?: string | null;
  assignedTo?: string | null;
}) {
  const { error } = await client().rpc("set_maintenance_request_status", {
    p_request_id: params.requestId,
    p_status: params.status,
    p_resolution_notes: params.resolutionNotes ?? undefined,
    p_assigned_to: params.assignedTo ?? undefined,
  });
  throwIfError(error);
}

// Chamados abertos (aguardando alguém começar) e quantos deles são urgentes.
export async function countOpenMaintenanceRequests() {
  const { data, error } = await client().from("maintenance_requests").select("urgency").eq("status", "open").limit(500);
  throwIfError(error);
  const rows = (data ?? []) as Array<{ urgency: MaintenanceUrgency }>;
  return { open: rows.length, urgent: rows.filter((row) => row.urgency === "urgent").length };
}

export async function getEquipmentName(equipmentId: string) {
  const { data, error } = await client().from("equipment").select("name").eq("id", equipmentId).maybeSingle();
  throwIfError(error);
  return (data as { name: string } | null)?.name ?? null;
}

// ---------------------------------------------------------------------------
// Compras
// ---------------------------------------------------------------------------

type PurchaseRequestRow = Omit<PurchaseRequest, "project_name" | "requested_by_name" | "decided_by_name" | "maintenance_equipment_name" | "estimated_amount" | "actual_amount"> & {
  equipment: { name: string } | null;
  estimated_amount: number | string;
  actual_amount: number | string | null;
  project: { name: string } | null;
  requester: { full_name: string } | null;
  decider: { full_name: string } | null;
};

export async function listPurchaseRequests() {
  const { data, error } = await client()
    .from("purchase_requests")
    .select(
      "id, project_id, requested_by, item, url, quantity, estimated_amount, urgency, funding_category, maintenance_request_id, for_maintenance, notes, status, decided_at, rejected_reason, actual_amount, purchased_at, delivered_at, created_at, project:projects!purchase_requests_project_id_fkey(name), requester:profiles!purchase_requests_requested_by_fkey(full_name), decider:profiles!purchase_requests_decided_by_fkey(full_name), equipment_id, equipment:equipment!purchase_requests_equipment_id_fkey(name)",
    )
    .order("created_at", { ascending: false });
  throwIfError(error);
  const rows = (data ?? []) as unknown as PurchaseRequestRow[];
  // Todos veem os pedidos, mas só os membros leem `projects`: o nome dos demais projetos vem de uma função própria.
  const unknownProjects = [...new Set(rows.filter((row) => row.project_id && !row.project).map((row) => row.project_id as string))];
  const projectNames = new Map<string, string>();
  if (unknownProjects.length > 0) {
    const { data: names, error: namesError } = await client().rpc("get_purchase_project_names", { p_project_ids: unknownProjects });
    throwIfError(namesError);
    for (const item of (names ?? []) as Array<{ id: string; name: string }>) projectNames.set(item.id, item.name);
  }
  return rows.map(({ decider, equipment, project, requester, ...row }) => ({
    ...row,
    estimated_amount: Number(row.estimated_amount),
    actual_amount: row.actual_amount === null ? null : Number(row.actual_amount),
    project_name:
      project?.name ??
      (row.project_id ? (projectNames.get(row.project_id) ?? "Projeto removido") : "Estoque geral do laboratório"),
    requested_by_name: requester?.full_name ?? null,
    decided_by_name: decider?.full_name ?? null,
    maintenance_equipment_name: equipment?.name ?? null,
  })) as PurchaseRequest[];
}

export type PurchaseInput = {
  item: string;
  url: string | null;
  quantity: number;
  estimatedAmount: number;
  notes: string | null;
  fundingCategory: FundingCategory;
  urgency: PurchaseUrgency;
  forMaintenance: boolean;
  /** Equipamento do gasto de manutenção; nulo quando não é para um equipamento específico. */
  equipmentId: string | null;
  /** Só na edição: novo destino do pedido (projeto, ou nulo para o estoque geral); indefinido mantém o atual. */
  projectId?: string | null;
};

export async function createPurchaseRequest(input: PurchaseInput & { projectId: string | null; maintenanceRequestId?: string | null; taskId?: string | null }) {
  const { error } = await client().from("purchase_requests").insert({
    project_id: input.projectId,
    item: input.item.trim(),
    url: input.url?.trim() || null,
    quantity: input.quantity,
    estimated_amount: input.estimatedAmount,
    funding_category: input.fundingCategory,
    urgency: input.urgency,
    for_maintenance: input.forMaintenance,
    equipment_id: input.equipmentId,
    maintenance_request_id: input.maintenanceRequestId ?? null,
    task_id: input.taskId ?? null,
    notes: input.notes?.trim() || null,
  });
  throwIfError(error);
}

export async function updatePurchaseRequest(requestId: string, input: PurchaseInput) {
  const { error } = await client().rpc("update_purchase_request", {
    p_request_id: requestId,
    p_item: input.item,
    p_url: input.url ?? "",
    p_quantity: input.quantity,
    p_estimated_amount: input.estimatedAmount,
    p_notes: input.notes ?? undefined,
    p_funding_category: input.fundingCategory,
    p_urgency: input.urgency,
    p_for_maintenance: input.forMaintenance,
    p_set_equipment: true,
    p_equipment_id: input.equipmentId ?? undefined,
    p_set_project: input.projectId !== undefined,
    p_project_id: input.projectId ?? undefined,
  });
  throwIfError(error);
}

export async function setPurchaseStatus(params: { requestId: string; status: PurchaseStatus; reason?: string | null; actualAmount?: number | null }) {
  const { error } = await client().rpc("set_purchase_status", {
    p_request_id: params.requestId,
    p_status: params.status,
    p_reason: params.reason ?? undefined,
    p_actual_amount: params.actualAmount ?? undefined,
  });
  throwIfError(error);
}

// Peças pedidas a partir de chamados de manutenção (só as que a pessoa pode ver) e a situação de cada uma.
export async function listPurchasesForMaintenance() {
  const { data, error } = await client()
    .from("purchase_requests")
    .select("id, maintenance_request_id, item, quantity, status")
    .not("maintenance_request_id", "is", null)
    .order("created_at", { ascending: false });
  throwIfError(error);
  return (data ?? []) as unknown as MaintenancePurchase[];
}

// Pedidos aguardando decisão e quantos deles são urgentes.
export async function countRequestedPurchases() {
  const { data, error } = await client().from("purchase_requests").select("urgency").eq("status", "requested").limit(500);
  throwIfError(error);
  const rows = (data ?? []) as Array<{ urgency: PurchaseUrgency }>;
  return { open: rows.length, urgent: rows.filter((row) => row.urgency === "urgent").length };
}

// ---------------------------------------------------------------------------
// Notificações (histórico e lido no banco)
// ---------------------------------------------------------------------------

const NOTIFICATION_COLUMNS = "id, type, params, link, entity_id, created_at, read_at";

export async function listNotifications(limit = 50, before?: string, signal?: AbortSignal): Promise<AppNotification[]> {
  let query = client().from("notifications").select(NOTIFICATION_COLUMNS).order("created_at", { ascending: false }).limit(limit);
  if (before) query = query.lt("created_at", before);
  if (signal) query = query.abortSignal(signal);
  const { data, error } = await query;
  throwIfError(error);
  return (data ?? []) as unknown as AppNotification[];
}

export async function countUnreadNotifications(signal?: AbortSignal): Promise<number> {
  let query = client().from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  if (signal) query = query.abortSignal(signal);
  const { count, error } = await query;
  throwIfError(error);
  return count ?? 0;
}

// Só `read_at` pode ser alterado (grant de coluna); sem `ids`, marca todas as não lidas (ou só dos `types`).
export async function markNotificationsRead(options: { ids?: string[]; types?: string[] } = {}) {
  let query = client().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (options.ids) query = query.in("id", options.ids);
  if (options.types) query = query.in("type", options.types);
  const { error } = await query;
  throwIfError(error);
}

export type NotificationPreference = { topic: NotificationGroup; in_app: boolean; push: boolean };

export async function listNotificationPreferences(): Promise<NotificationPreference[]> {
  const { data, error } = await client().from("notification_preferences").select("topic, in_app, push");
  throwIfError(error);
  return (data ?? []) as unknown as NotificationPreference[];
}

// Só `in_app` e `push` podem ser alterados (grant de coluna), então atualiza e, se ainda não havia linha, cria.
export async function saveNotificationPreference(profileId: string, preference: NotificationPreference) {
  const { data, error } = await client()
    .from("notification_preferences")
    .update({ in_app: preference.in_app, push: preference.push })
    .eq("profile_id", profileId)
    .eq("topic", preference.topic)
    .select("topic");
  throwIfError(error);
  if (data && data.length > 0) return;
  const { error: insertError } = await client()
    .from("notification_preferences")
    .insert({ profile_id: profileId, topic: preference.topic, in_app: preference.in_app, push: preference.push });
  throwIfError(insertError);
}

// ---------------------------------------------------------------------------
// Pedidos de entrada em projetos
// ---------------------------------------------------------------------------

type ProjectDirectoryRow = Omit<ProjectDirectoryEntry, "members" | "my_request_status"> & {
  members: ProjectMember[] | null;
  my_request_status: string | null;
};

function mapDirectoryEntry(row: ProjectDirectoryRow): ProjectDirectoryEntry {
  return {
    ...row,
    members: row.members ?? [],
    my_request_status: row.my_request_status === "pending" ? "pending" : null,
  };
}

// Resumo de todos os projetos (qualquer pessoa ativa); o financiamento, as tarefas e as compras ficam de fora.
export async function listProjectDirectory(): Promise<ProjectDirectoryEntry[]> {
  const { data, error } = await client().rpc("list_project_directory", {});
  throwIfError(error);
  return ((data ?? []) as unknown as ProjectDirectoryRow[]).map(mapDirectoryEntry);
}

export async function getProjectDirectoryEntry(id: string): Promise<ProjectDirectoryEntry | null> {
  const { data, error } = await client().rpc("list_project_directory", { p_project_id: id });
  throwIfError(error);
  const [row] = (data ?? []) as unknown as ProjectDirectoryRow[];
  return row ? mapDirectoryEntry(row) : null;
}

export async function requestProjectJoin(projectId: string, message: string) {
  const { error } = await client().rpc("request_project_join", { p_project_id: projectId, p_message: message });
  throwIfError(error);
}

export async function cancelProjectJoinRequest(requestId: string) {
  const { error } = await client().rpc("cancel_project_join_request", { p_request_id: requestId });
  throwIfError(error);
}

export async function decideProjectJoinRequest(requestId: string, approve: boolean) {
  const { error } = await client().rpc("decide_project_join_request", { p_request_id: requestId, p_approve: approve });
  throwIfError(error);
}

// Pedidos pendentes de um projeto (só membros e coordenadores leem os dos outros).
export async function listProjectJoinRequests(projectId: string): Promise<ProjectJoinRequest[]> {
  const { data, error } = await client()
    .from("project_join_requests")
    .select("id, project_id, profile_id, message, created_at, requester:profiles!project_join_requests_profile_id_fkey(full_name, avatar_url)")
    .eq("project_id", projectId)
    .eq("status", "pending")
    .order("created_at");
  throwIfError(error);
  return ((data ?? []) as unknown as Array<Omit<ProjectJoinRequest, "requester_name" | "requester_avatar_url"> & { requester: { full_name: string; avatar_url: string | null } | null }>).map(
    ({ requester, ...row }) => ({ ...row, requester_name: requester?.full_name ?? "", requester_avatar_url: requester?.avatar_url ?? null }),
  );
}

// ---------------------------------------------------------------------------
// Sugestões de projeto e de habilidade
// ---------------------------------------------------------------------------

export async function createCatalogSuggestion(params: {
  kind: CatalogSuggestionKind;
  name: string;
  description?: string | null;
  projectKind?: ProjectKind | null;
  startsOn?: string | null;
  endsOn?: string | null;
}) {
  const { data, error } = await client().rpc("create_catalog_suggestion", {
    p_kind: params.kind,
    p_name: params.name,
    p_description: params.description ?? undefined,
    p_project_kind: params.projectKind ?? undefined,
    p_starts_on: params.startsOn ?? undefined,
    p_ends_on: params.endsOn ?? undefined,
  });
  throwIfError(error);
  return data as string;
}

// Coordenação: o que ainda espera decisão, da mais antiga para a mais nova.
export async function listPendingCatalogSuggestions(kind?: CatalogSuggestionKind) {
  let query = client()
    .from("catalog_suggestions")
    .select("id, kind, name, description, project_kind, starts_on, ends_on, created_by, created_at, author:profiles!catalog_suggestions_created_by_fkey(full_name)")
    .eq("status", "pending")
    .order("created_at");
  if (kind) query = query.eq("kind", kind);
  const { data, error } = await query;
  throwIfError(error);
  return ((data ?? []) as unknown as Array<Omit<CatalogSuggestion, "author_name"> & { author: { full_name: string } | null }>).map(
    ({ author, ...row }) => ({ ...row, author_name: author?.full_name ?? null }),
  ) as CatalogSuggestion[];
}

export async function resolveCatalogSuggestion(id: string, status: "approved" | "dismissed", created?: { projectId?: string; skillId?: string }) {
  const { error } = await client().rpc("resolve_catalog_suggestion", {
    p_id: id,
    p_status: status,
    p_project_id: created?.projectId ?? undefined,
    p_skill_id: created?.skillId ?? undefined,
  });
  throwIfError(error);
}

// Coordenação: quantas sugestões de projeto e de habilidade esperam decisão (para a Inicial).
export async function countPendingCatalogSuggestions() {
  const { data, error } = await client().from("catalog_suggestions").select("kind").eq("status", "pending");
  throwIfError(error);
  const rows = (data ?? []) as Array<{ kind: CatalogSuggestionKind }>;
  return { projects: rows.filter((row) => row.kind === "project").length, skills: rows.filter((row) => row.kind === "skill").length };
}

// O que a própria pessoa já sugeriu, da mais nova para a mais antiga.
export async function listMyCatalogSuggestions(profileId: string, kind: CatalogSuggestionKind) {
  const { data, error } = await client()
    .from("catalog_suggestions")
    .select("id, kind, name, status, project_id, created_at")
    .eq("created_by", profileId)
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .limit(20);
  throwIfError(error);
  return (data ?? []) as MyCatalogSuggestion[];
}

// Traduz o nome (português) para inglês e espanhol pela função translate-name. É um favor: se falhar ou não
// estiver configurada, devolve vazio e o nome em português continua valendo.
export async function translateName(text: string): Promise<{ en: string | null; es: string | null }> {
  try {
    const { data, error } = await client().functions.invoke("translate-name", { body: { text } });
    if (error || !data) return { en: null, es: null };
    const result = data as { en?: unknown; es?: unknown };
    return { en: typeof result.en === "string" ? result.en : null, es: typeof result.es === "string" ? result.es : null };
  } catch {
    return { en: null, es: null };
  }
}
