import { t } from "../i18n";
import { FormEvent, useEffect, useState } from "react";
import { Building2, Clock3, ImageIcon, Pencil, Plus, Power, Timer, Utensils, X } from "lucide-react";

import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { TimezoneSelect } from "../components/ui/TimezoneSelect";
import { useAuth } from "../lib/auth";
import { formatSchedulePeriod, type LabSchedulePeriod } from "../lib/domain";
import { ImageEditor } from "../components/ui/ImageEditor";
import { getTimerSettings, listLabSchedulePeriods, removeLabLogo, saveLabSchedulePeriod, updateLabBreaks, updateLabSettings, updateTimerCheckin, uploadLabLogo, validateLabLogoFile, type LogoVariant } from "../lib/supabaseRepository";

type MealBreakId = "lunch" | "dinner";

const weekdays = [
  { value: 1, get label() { return t("weekday.1"); } }, { value: 2, get label() { return t("weekday.2"); } },
  { value: 3, get label() { return t("weekday.3"); } }, { value: 4, get label() { return t("weekday.4"); } },
  { value: 5, get label() { return t("weekday.5"); } }, { value: 6, get label() { return t("weekday.6"); } },
  { value: 0, get label() { return t("weekday.0"); } },
];

export function Administracao() {
  const { labSettings, refreshInstallation } = useAuth();
  const [periods, setPeriods] = useState<LabSchedulePeriod[]>([]);
  const [labName, setLabName] = useState("");
  const [labAcronym, setLabAcronym] = useState("");
  const [labTimezone, setLabTimezone] = useState("America/Sao_Paulo");
  const [privacyContactEmail, setPrivacyContactEmail] = useState("");
  const [capacity, setCapacity] = useState(10);
  const [operatingWeekdays, setOperatingWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [timerMinutes, setTimerMinutes] = useState(60);
  const [timerGrace, setTimerGrace] = useState(60);
  const [timerMessage, setTimerMessage] = useState("");
  const [timerError, setTimerError] = useState("");
  const [timerSaving, setTimerSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingPeriodId, setEditingPeriodId] = useState<string | "new" | null>(null);
  const [editingBreakId, setEditingBreakId] = useState<MealBreakId | null>(null);
  const [draftStart, setDraftStart] = useState("08:00");
  const [draftEnd, setDraftEnd] = useState("10:00");
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [scheduleMessage, setScheduleMessage] = useState("");
  const [scheduleError, setScheduleError] = useState("");
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoPending, setLogoPending] = useState<Record<LogoVariant, File | "remove" | null>>({ light: null, dark: null, favicon: null });
  const [logoToAdjust, setLogoToAdjust] = useState<{ variant: LogoVariant; file: File } | null>(null);
  const [logoPreview, setLogoPreview] = useState<Record<LogoVariant, string | null>>({ light: null, dark: null, favicon: null });
  const [logoMessage, setLogoMessage] = useState("");
  const [logoError, setLogoError] = useState("");

  async function reloadPeriods() { setPeriods(await listLabSchedulePeriods(true)); }

  useEffect(() => { reloadPeriods().catch(() => setScheduleError(t("admin.errLoadShifts"))); }, []);
  useEffect(() => {
    getTimerSettings()
      .then((settings) => { setTimerMinutes(settings.timer_checkin_minutes); setTimerGrace(settings.timer_grace_minutes); })
      .catch(() => setTimerError(t("admin.timerLoadError")));
  }, []);
  useEffect(() => {
    if (!labSettings) return;
    setLabName(labSettings.name ?? ""); setLabAcronym(labSettings.acronym ?? "");
    setLabTimezone(labSettings.timezone); setPrivacyContactEmail(labSettings.privacy_contact_email ?? "");
    setCapacity(labSettings.workspace_capacity); setOperatingWeekdays(labSettings.operating_weekdays);
  }, [labSettings]);

  function clearLogoPreview(variant: LogoVariant) {
    setLogoPreview((current) => {
      if (current[variant]) URL.revokeObjectURL(current[variant] as string);
      return { ...current, [variant]: null };
    });
  }

  // SVG é vetor e vai direto; as outras imagens passam pelo editor antes.
  function chooseLogo(variant: LogoVariant, file: File | undefined) {
    if (!file) return;
    setLogoError(""); setLogoMessage("");
    if (["image/png", "image/jpeg", "image/webp"].includes(file.type)) setLogoToAdjust({ variant, file });
    else void stageLogo(variant, file);
  }

  async function stageLogo(variant: LogoVariant, file: File) {
    setLogoToAdjust(null);
    try { await validateLabLogoFile(file); }
    catch (reason) { setLogoError(reason instanceof Error ? reason.message : t("logo.errSave")); return; }
    setLogoPreview((current) => {
      if (current[variant]) URL.revokeObjectURL(current[variant] as string);
      return { ...current, [variant]: URL.createObjectURL(file) };
    });
    setLogoPending((current) => ({ ...current, [variant]: file }));
  }

  function stageLogoRemoval(variant: LogoVariant) {
    setLogoError(""); setLogoMessage("");
    clearLogoPreview(variant);
    setLogoPending((current) => ({ ...current, [variant]: "remove" }));
  }

  function undoLogoStage(variant: LogoVariant) {
    clearLogoPreview(variant);
    setLogoPending((current) => ({ ...current, [variant]: null }));
  }

  function discardLogoChanges() {
    undoLogoStage("light"); undoLogoStage("dark"); undoLogoStage("favicon");
    setLogoError(""); setLogoMessage("");
  }

  const hasLogoChanges = logoPending.light !== null || logoPending.dark !== null || logoPending.favicon !== null;

  async function saveLogos() {
    setLogoBusy(true); setLogoError(""); setLogoMessage("");
    try {
      for (const variant of ["light", "dark", "favicon"] as const) {
        const pending = logoPending[variant];
        if (pending === "remove") await removeLabLogo(variant);
        else if (pending) await uploadLabLogo(variant, pending);
      }
      await refreshInstallation();
      discardLogoChanges();
      setLogoMessage(t("logo.saved"));
    } catch (reason) { setLogoError(reason instanceof Error ? reason.message : t("logo.errSave")); }
    finally { setLogoBusy(false); }
  }

  function renderLogoSlot(variant: LogoVariant) {
    const saved = variant === "light" ? labSettings?.logo_light_url : variant === "dark" ? labSettings?.logo_dark_url : labSettings?.favicon_url;
    const pending = logoPending[variant];
    const url = pending === "remove" ? null : (logoPreview[variant] ?? saved ?? null);
    return (
      <div className="grid content-start gap-3">
        <p className="font-semibold">{t(variant === "light" ? "logo.light" : variant === "dark" ? "logo.dark" : "logo.favicon")}</p>
        <div className={["flex h-28 items-center justify-center rounded-lg border p-3", pending !== null ? "border-accent" : "border-border", variant === "dark" ? "bg-[#0b1220]" : "bg-white"].join(" ")}>
          {url ? <img alt={t("logo.alt")} className="max-h-full max-w-full object-contain" src={url} /> : <span className="flex items-center gap-2 text-sm text-muted"><ImageIcon className="h-4 w-4" aria-hidden="true" />{t("logo.empty")}</span>}
        </div>
        {pending !== null ? <p className="text-sm font-semibold text-accent-dark">{pending === "remove" ? t("logo.pendingRemoval") : t("logo.pending")}</p> : null}
        <div className="flex flex-wrap gap-2">
          <label className={["inline-flex min-h-9 cursor-pointer items-center rounded-xl border border-primary bg-surface px-3 text-sm font-semibold text-primary transition hover:bg-primary-soft", logoBusy ? "pointer-events-none opacity-60" : ""].join(" ")}>
            {url ? t("logo.replace") : t("logo.choose")}
            <input accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" disabled={logoBusy} type="file" onChange={(event) => { chooseLogo(variant, event.target.files?.[0]); event.target.value = ""; }} />
          </label>
          {pending !== null ? <Button className="min-h-9 px-3 py-1.5 text-sm" disabled={logoBusy} onClick={() => undoLogoStage(variant)} variant="ghost">{t("logo.undo")}</Button> : saved ? <Button className="min-h-9 px-3 py-1.5 text-sm" disabled={logoBusy} onClick={() => stageLogoRemoval(variant)} variant="ghost">{t("logo.remove")}</Button> : null}
        </div>
        {variant === "favicon" && url ? <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2"><img alt="" className="h-8 w-8 object-contain" src={url} /><img alt="" className="h-4 w-4 object-contain" src={url} /></div> : null}
        {variant === "dark" ? <p className="text-sm text-muted">{t("logo.darkHint")}</p> : null}
        {variant === "favicon" ? <p className="text-sm text-muted">{t("logo.faviconHint")}</p> : null}
      </div>
    );
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    try {
      await updateLabSettings({ name: labName, acronym: labAcronym, timezone: labTimezone,
        privacyContactEmail, workspaceCapacity: capacity, operatingWeekdays });
      await refreshInstallation(); setMessage(t("admin.settingsSaved"));
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("admin.errSave")); }
    finally { setSaving(false); }
  }

  async function saveTimerSettings(event: FormEvent) {
    event.preventDefault(); setTimerSaving(true); setTimerError(""); setTimerMessage("");
    try {
      await updateTimerCheckin({ minutes: timerMinutes, graceMinutes: timerGrace });
      setTimerMessage(t("admin.timerSaved"));
    } catch (reason) { setTimerError(reason instanceof Error && reason.message.includes("invalid_timer_settings") ? t("admin.timerInvalid") : t("admin.errSave")); }
    finally { setTimerSaving(false); }
  }

  function scheduleErrorMessage(reason: unknown, fallback: string) {
    const value = reason instanceof Error ? reason.message : "";
    if (value.includes("schedule_period_overlap") || value.includes("unique_interval")) {
      return t("admin.errOverlap");
    }
    if (value.includes("schedule_period_break_overlap")) {
      return t("admin.errBreakOverlap");
    }
    if (value.includes("meal_break_overlap")) {
      return t("admin.errMealOverlap");
    }
    if (value.includes("invalid_meal_breaks")) {
      return t("admin.errMealBreaks");
    }
    if (value.includes("active_schedule_period_required")) {
      return t("admin.errNeedActive");
    }
    if (value.includes("invalid_schedule_period")) {
      return t("admin.errInvalidPeriod");
    }
    return fallback;
  }

  function beginEdit(period: LabSchedulePeriod) {
    setEditingBreakId(null);
    setEditingPeriodId(period.id);
    setDraftStart(period.starts_at.slice(0, 5));
    setDraftEnd(period.ends_at.slice(0, 5));
    setScheduleError(""); setScheduleMessage("");
  }

  function beginCreate() {
    setEditingBreakId(null);
    setEditingPeriodId("new"); setDraftStart("08:00"); setDraftEnd("10:00");
    setScheduleError(""); setScheduleMessage("");
  }

  function cancelPeriodEdit() {
    setEditingPeriodId(null); setEditingBreakId(null); setScheduleError("");
  }

  function beginBreakEdit(breakId: MealBreakId) {
    if (!labSettings) return;
    setEditingPeriodId(null); setEditingBreakId(breakId);
    setDraftStart((breakId === "lunch" ? labSettings.lunch_starts_at : labSettings.dinner_starts_at).slice(0, 5));
    setDraftEnd((breakId === "lunch" ? labSettings.lunch_ends_at : labSettings.dinner_ends_at).slice(0, 5));
    setScheduleError(""); setScheduleMessage("");
  }

  async function persistPeriod() {
    const existing = periods.find((period) => period.id === editingPeriodId);
    setScheduleError(""); setScheduleMessage(""); setSavingPeriod(true);
    try {
      await saveLabSchedulePeriod({ id: existing?.id, startsAt: draftStart,
        endsAt: draftEnd, isActive: existing?.is_active ?? true });
      await reloadPeriods(); setEditingPeriodId(null);
      setScheduleMessage(existing ? t("admin.shiftUpdated") : t("admin.shiftAdded"));
    } catch (reason) {
      setScheduleError(scheduleErrorMessage(reason, existing
        ? t("admin.errUpdateShift") : t("admin.errAddShift")));
    } finally { setSavingPeriod(false); }
  }

  async function togglePeriod(period: LabSchedulePeriod) {
    setScheduleError(""); setScheduleMessage(""); setSavingPeriod(true);
    try {
      await saveLabSchedulePeriod({ id: period.id, startsAt: period.starts_at.slice(0, 5),
        endsAt: period.ends_at.slice(0, 5), isActive: !period.is_active });
      await reloadPeriods();
      setScheduleMessage(period.is_active ? t("admin.shiftDeactivated") : t("admin.shiftActivated"));
    } catch (reason) {
      setScheduleError(scheduleErrorMessage(reason, t("admin.errToggleShift")));
    } finally { setSavingPeriod(false); }
  }

  async function persistBreak() {
    if (!labSettings || !editingBreakId) return;
    setScheduleError(""); setScheduleMessage(""); setSavingPeriod(true);
    try {
      await updateLabBreaks({
        lunchStartsAt: editingBreakId === "lunch" ? draftStart : labSettings.lunch_starts_at,
        lunchEndsAt: editingBreakId === "lunch" ? draftEnd : labSettings.lunch_ends_at,
        dinnerStartsAt: editingBreakId === "dinner" ? draftStart : labSettings.dinner_starts_at,
        dinnerEndsAt: editingBreakId === "dinner" ? draftEnd : labSettings.dinner_ends_at,
      });
      await refreshInstallation(); setEditingBreakId(null);
      setScheduleMessage(t(editingBreakId === "lunch" ? "admin.lunchUpdated" : "admin.dinnerUpdated"));
    } catch (reason) {
      setScheduleError(scheduleErrorMessage(reason, t("admin.errUpdateBreak")));
    } finally { setSavingPeriod(false); }
  }

  function renderPeriodEditor(period?: LabSchedulePeriod) {
    const title = period
      ? t("admin.editRange", { range: formatSchedulePeriod(period.starts_at, period.ends_at) })
      : t("admin.newShift");
    return (
      <div className="rounded-lg border border-primary bg-primary-soft/30 p-4">
        <p className="mb-3 text-base font-bold text-text">{title}</p>
        <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <label className="grid gap-1 text-sm font-semibold">{t("admin.start")}<input className="min-h-11 rounded-lg border border-border bg-surface px-3" type="time" value={draftStart} onChange={(event) => setDraftStart(event.target.value)} /></label>
          <label className="grid gap-1 text-sm font-semibold">{t("admin.end")}<input className="min-h-11 rounded-lg border border-border bg-surface px-3" type="time" value={draftEnd} onChange={(event) => setDraftEnd(event.target.value)} /></label>
          <div className="grid grid-cols-2 gap-2 md:min-w-[232px]">
            <Button className="w-full px-3 text-base" disabled={savingPeriod} onClick={cancelPeriodEdit} variant="secondary"><X className="mr-2 h-4 w-4" />{t("common.cancel")}</Button>
            <Button className="w-full px-3 text-base" disabled={savingPeriod} onClick={persistPeriod}>{savingPeriod ? t("common.saving") : t("admin.save")}</Button>
          </div>
        </div>
      </div>
    );
  }

  function renderBreakEditor(breakId: MealBreakId) {
    const label = t(breakId === "lunch" ? "admin.lunch" : "admin.dinner");
    return (
      <div className="rounded-lg border border-warning bg-warning-soft/40 p-4">
        <p className="mb-3 text-base font-bold text-text">{t("admin.editBreak", { name: label.toLowerCase() })}</p>
        <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <label className="grid gap-1 text-sm font-semibold">{t("admin.start")}<input className="min-h-11 rounded-lg border border-border bg-surface px-3" type="time" value={draftStart} onChange={(event) => setDraftStart(event.target.value)} /></label>
          <label className="grid gap-1 text-sm font-semibold">{t("admin.end")}<input className="min-h-11 rounded-lg border border-border bg-surface px-3" type="time" value={draftEnd} onChange={(event) => setDraftEnd(event.target.value)} /></label>
          <div className="grid grid-cols-2 gap-2 md:min-w-[232px]">
            <Button className="w-full px-3 text-base" disabled={savingPeriod} onClick={cancelPeriodEdit} variant="secondary"><X className="mr-2 h-4 w-4" />{t("common.cancel")}</Button>
            <Button className="w-full px-3 text-base" disabled={savingPeriod} onClick={persistBreak}>{savingPeriod ? t("common.saving") : t("admin.save")}</Button>
          </div>
        </div>
      </div>
    );
  }

  const timelineItems: Array<
    | { kind: "period"; startsAt: string; period: LabSchedulePeriod }
    | { kind: "break"; startsAt: string; endsAt: string; breakId: MealBreakId; label: string }
  > = periods.map((period) => ({ kind: "period", startsAt: period.starts_at, period }));
  if (labSettings) {
    timelineItems.push(
      { kind: "break", breakId: "lunch", label: t("admin.lunch"), startsAt: labSettings.lunch_starts_at, endsAt: labSettings.lunch_ends_at },
      { kind: "break", breakId: "dinner", label: t("admin.dinner"), startsAt: labSettings.dinner_starts_at, endsAt: labSettings.dinner_ends_at },
    );
  }
  timelineItems.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
  const hasOpenEditor = editingPeriodId !== null || editingBreakId !== null;

  return (
    <div>
      <PageHeader title={t("admin.title")} description={t("admin.subtitle")} />
      {message ? <p className="mb-4 rounded-lg border border-success bg-success-soft p-3 font-semibold text-success-dark">{message}</p> : null}
      {error ? <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 font-semibold text-danger">{error}</p> : null}

      <Card className="mb-5">
        <div className="mb-5 flex items-start gap-3"><div className="rounded-lg bg-primary-soft p-3 text-primary"><Building2 className="h-5 w-5" /></div><div><h2 className="text-2xl font-bold">{t("admin.labTitle")}</h2><p className="mt-1 text-muted">{t("admin.labHint")}</p></div></div>
        <form className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3" onSubmit={saveSettings}>
          <label className="grid gap-2 font-semibold">{t("admin.name")}<input className="min-h-11 rounded-lg border border-border bg-background px-4 font-normal" required value={labName} onChange={(e) => setLabName(e.target.value)} /></label>
          <label className="grid gap-2 font-semibold">{t("admin.acronym")}<input className="min-h-11 rounded-lg border border-border bg-background px-4 font-normal uppercase" required value={labAcronym} onChange={(e) => setLabAcronym(e.target.value)} /></label>
          <label className="grid gap-2 font-semibold">{t("admin.timezone")}<TimezoneSelect id="admin-timezone" value={labTimezone} onChange={setLabTimezone} /></label>
          <label className="grid gap-2 font-semibold">{t("admin.privacyContact")}<input className="min-h-11 rounded-lg border border-border bg-background px-4 font-normal" required type="email" value={privacyContactEmail} onChange={(e) => setPrivacyContactEmail(e.target.value)} /></label>
          <label className="grid gap-2 font-semibold">{t("admin.capacity")}<input className="min-h-11 rounded-lg border border-border bg-background px-4 font-normal" min={1} required type="number" value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} /><span className="text-sm font-normal text-muted">{t("admin.capacityHint")}</span></label>
          <fieldset className="md:col-span-2 xl:col-span-3"><legend className="mb-2 font-semibold">{t("admin.operatingDays")}</legend><div className="flex flex-wrap gap-2">{weekdays.map((day) => <label className="flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-3" key={day.value}><input checked={operatingWeekdays.includes(day.value)} type="checkbox" onChange={(e) => setOperatingWeekdays((current) => e.target.checked ? [...current, day.value] : current.filter((value) => value !== day.value))} />{day.label}</label>)}</div></fieldset>
          <div className="md:col-span-2 xl:col-span-3"><Button disabled={saving || operatingWeekdays.length === 0} type="submit">{saving ? t("common.saving") : t("admin.saveSettings")}</Button></div>
        </form>
      </Card>

      <Card className="mb-5">
        <div className="mb-5 flex items-start gap-3"><div className="rounded-lg bg-primary-soft p-3 text-primary"><Timer className="h-5 w-5" /></div><div><h2 className="text-2xl font-bold">{t("admin.timerTitle")}</h2><p className="mt-1 text-muted">{t("admin.timerHint")}</p></div></div>
        {timerMessage ? <p className="mb-4 rounded-lg border border-success bg-success-soft p-3 font-semibold text-success-dark">{timerMessage}</p> : null}
        {timerError ? <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 font-semibold text-danger">{timerError}</p> : null}
        <form className="grid items-start gap-4 md:grid-cols-2" onSubmit={saveTimerSettings}>
          <label className="grid gap-2 font-semibold">{t("admin.timerCheckin")}<input className="min-h-11 rounded-lg border border-border bg-background px-4 font-normal" max={1440} min={1} required type="number" value={timerMinutes} onChange={(e) => setTimerMinutes(Number(e.target.value))} /><span className="text-sm font-normal text-muted">{t("admin.timerCheckinHint")}</span></label>
          <label className="grid gap-2 font-semibold">{t("admin.timerGrace")}<input className="min-h-11 rounded-lg border border-border bg-background px-4 font-normal" max={240} min={0} required type="number" value={timerGrace} onChange={(e) => setTimerGrace(Number(e.target.value))} /><span className="text-sm font-normal text-muted">{t("admin.timerGraceHint")}</span></label>
          <div className="md:col-span-2"><Button disabled={timerSaving} type="submit">{timerSaving ? t("common.saving") : t("admin.timerSave")}</Button></div>
        </form>
      </Card>

      <Card className="mb-5">
        <div className="mb-5 flex items-start gap-3"><div className="rounded-lg bg-primary-soft p-3 text-primary"><ImageIcon className="h-5 w-5" /></div><div><h2 className="text-2xl font-bold">{t("logo.title")}</h2><p className="mt-1 text-muted">{t("logo.hint")}</p><p className="mt-2 text-sm font-semibold text-muted">{t("logo.sizeHint")}</p></div></div>
        {logoMessage ? <p className="mb-4 rounded-lg border border-success bg-success-soft p-3 font-semibold text-success-dark">{logoMessage}</p> : null}
        {logoError ? <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 font-semibold text-danger">{logoError}</p> : null}
        <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-3">
          {renderLogoSlot("light")}
          {renderLogoSlot("dark")}
          {renderLogoSlot("favicon")}
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button disabled={!hasLogoChanges || logoBusy} onClick={saveLogos}>{logoBusy ? t("common.saving") : t("logo.saveButton")}</Button>
          {hasLogoChanges ? <Button disabled={logoBusy} onClick={discardLogoChanges} variant="ghost">{t("logo.discard")}</Button> : null}
        </div>
      </Card>

      <Card>
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3"><div className="rounded-lg bg-primary-soft p-3 text-primary"><Clock3 className="h-5 w-5" /></div><div><h2 className="text-2xl font-bold">{t("admin.shiftsTitle")}</h2><p className="mt-1 text-muted">{t("admin.shiftsHint")}</p><p className="mt-1 text-sm font-semibold text-muted">{t("admin.shiftsSorted")}</p></div></div>
          <Button className="w-full shrink-0 sm:w-auto" disabled={hasOpenEditor || savingPeriod} onClick={beginCreate}><Plus className="mr-2 h-4 w-4" />{t("admin.addShift")}</Button>
        </div>

        {scheduleMessage ? <p className="mb-4 rounded-lg border border-success bg-success-soft p-3 font-semibold text-success-dark">{scheduleMessage}</p> : null}
        {scheduleError ? <p className="mb-4 rounded-lg border border-danger bg-danger-soft p-3 font-semibold text-danger">{scheduleError}</p> : null}

        <div className="grid gap-3">
          {editingPeriodId === "new" ? renderPeriodEditor() : null}
          {timelineItems.map((item) => {
            if (item.kind === "break") {
              if (editingBreakId === item.breakId) return <div key={item.breakId}>{renderBreakEditor(item.breakId)}</div>;
              return (
                <article className="flex flex-col gap-4 rounded-lg border border-warning bg-warning-soft/30 p-4 sm:flex-row sm:items-center sm:justify-between" key={item.breakId}>
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="rounded-lg bg-warning-soft p-2.5 text-warning-dark"><Utensils className="h-5 w-5" /></div>
                    <div><p className="font-bold text-text">{item.label}</p><p className="text-xl font-bold text-text">{formatSchedulePeriod(item.startsAt, item.endsAt)}</p><div className="mt-1"><StatusBadge label={t("admin.breakBadge")} variant="warning" /></div></div>
                  </div>
                  <Button aria-label={t("admin.editBreakAria", { label: item.label })} className="w-full px-3 text-base sm:w-28" disabled={hasOpenEditor || savingPeriod} onClick={() => beginBreakEdit(item.breakId)} variant="secondary"><Pencil className="mr-2 h-4 w-4" />{t("admin.edit")}</Button>
                </article>
              );
            }
            const { period } = item;
            if (editingPeriodId === period.id) return <div key={period.id}>{renderPeriodEditor(period)}</div>;
            return (
              <article className={["flex flex-col gap-4 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between", period.is_active ? "" : "opacity-70"].join(" ")} key={period.id}>
                <div className="flex min-w-0 items-center gap-3">
                  <div className={["rounded-lg p-2.5", period.is_active ? "bg-primary-soft text-primary" : "bg-border/60 text-muted"].join(" ")}><Clock3 className="h-5 w-5" /></div>
                  <div><p className={["text-xl font-bold", period.is_active ? "text-text" : "text-muted"].join(" ")}>{formatSchedulePeriod(period.starts_at, period.ends_at)}</p><div className="mt-1"><StatusBadge label={period.is_active ? t("admin.active") : t("admin.inactive")} variant={period.is_active ? "success" : "neutral"} /></div></div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:w-auto">
                  <Button aria-label={t("admin.editShiftAria", { range: formatSchedulePeriod(period.starts_at, period.ends_at) })} className="w-full px-3 text-base sm:w-28" disabled={hasOpenEditor || savingPeriod} onClick={() => beginEdit(period)} variant="secondary"><Pencil className="mr-2 h-4 w-4" />{t("admin.edit")}</Button>
                  <Button aria-label={t("admin.toggleShiftAria", { action: period.is_active ? t("admin.deactivate") : t("admin.activate"), range: formatSchedulePeriod(period.starts_at, period.ends_at) })} className="w-full px-3 text-base sm:w-28" disabled={hasOpenEditor || savingPeriod} onClick={() => togglePeriod(period)} variant={period.is_active ? "ghost" : "primary"}><Power className="mr-2 h-4 w-4" />{period.is_active ? t("admin.deactivate") : t("admin.activate")}</Button>
                </div>
              </article>
            );
          })}
        </div>
      </Card>
      {logoToAdjust ? (
        <ImageEditor
          file={logoToAdjust.file}
          aspects={logoToAdjust.variant === "favicon"
            ? [{ label: "imageEditor.square", value: 1 }]
            : [{ label: "imageEditor.original", value: null }, { label: "imageEditor.square", value: 1 }, { label: "imageEditor.wide", value: 3 }]}
          allowFit
          format="image/png"
          maxSide={logoToAdjust.variant === "favicon" ? 256 : 800}
          onCancel={() => setLogoToAdjust(null)}
          onDone={(file) => void stageLogo(logoToAdjust.variant, file)}
        />
      ) : null}
    </div>
  );
}
