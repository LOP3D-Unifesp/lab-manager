import { createClient } from "@supabase/supabase-js";
import { isLoopbackUrl } from "./bootstrap-lib.mjs";

const timeZone = "America/Sao_Paulo";
const weekdays = [1, 2, 3, 4, 5];
const password = "LabManager123!";
const researchers = [
  { email: "pesquisadora@lab.local", full_name: "Lia Demo", academic_affiliation: "masters", requires_booking_approval: false },
  { email: "manutencao@lab.local", full_name: "Caio Demo", academic_affiliation: "technician", is_maintainer: true, requires_booking_approval: false },
  { email: "aprovacao@lab.local", full_name: "Nina Demo", academic_affiliation: "ic", requires_booking_approval: true },
];

function businessDay(offset) {
  const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date());
  const date = new Date(`${localDate}T12:00:00Z`);
  const step = Math.sign(offset);
  for (let remaining = Math.abs(offset); remaining > 0;) {
    date.setUTCDate(date.getUTCDate() + step);
    if (weekdays.includes(date.getUTCDay())) remaining--;
  }
  return date.toISOString().slice(0, 10);
}

function labTime(date, time) {
  const wallClock = new Date(`${date}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(wallClock);
  const localClock = new Date(`${date}T${parts}:00Z`);
  return new Date(2 * wallClock.getTime() - localClock.getTime()).toISOString();
}

async function result(label, request) {
  const { data, error } = await request;
  if (error) throw new Error(`Seed local — ${label}: ${error.message}`, { cause: error });
  return data;
}

export async function seedLocalTestData(environment, coordinatorId) {
  if (!isLoopbackUrl(environment.url)) throw new Error("A seed de testes exige uma URL local.");

  const db = createClient(environment.url, environment.serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const add = (table, rows) => result(table, db.from(table).insert(rows, { defaultToNull: false }));
  const addOne = (table, row) => result(table, db.from(table).insert(row).select("id").single());
  const getOne = (table, column, value) =>
    result(table, db.from(table).select("id").eq(column, value).single());

  const profiles = [];
  for (const profile of researchers) {
    const { user } = await result(`conta ${profile.email}`, db.auth.admin.createUser({
      email: profile.email, password, email_confirm: true,
    }));
    await add("profiles", { ...profile, id: user.id, role: "researcher", is_active: true });
    await add("profile_private_data", { profile_id: user.id });
    profiles.push(user.id);
  }
  const [researcher, maintainer, trainee] = profiles;
  const cadence = await result("turnos", db.from("lab_schedule_periods")
    .select("id,starts_at,ends_at").eq("is_active", true).in("sort_order", [20, 30]).order("sort_order"));
  const [morning, afternoon] = cadence;
  if (!morning || !afternoon) throw new Error("Seed local — turnos padrão não encontrados.");
  const cad = await addOne("skills", { name: "Modelagem CAD", description: "Projeto de peças paramétricas." });
  const repair = await addOne("skills", { name: "Manutenção de impressoras", description: "Diagnóstico e calibração." });
  await add("profile_skills", [
    { profile_id: researcher, skill_id: cad.id },
    { profile_id: maintainer, skill_id: repair.id },
    { profile_id: trainee, skill_id: cad.id },
  ]);
  await add("availability_slots", profiles.map((profile_id, index) => {
    const period = index === 1 ? morning : afternoon;
    return {
      profile_id, schedule_period_id: period.id, weekday: index + 1,
      starts_at: period.starts_at, ends_at: period.ends_at, work_mode: "onsite",
    };
  }));

  const history = businessDay(-5);
  const tomorrow = businessDay(1);
  const upcoming = businessDay(3);
  const due = businessDay(8);
  const prototypeName = "Bancada modular de prototipagem";
  const prototype = await addOne("projects", {
    name: prototypeName, description: "Desenvolvimento de suportes e gabaritos modulares.",
    status: "active", created_by: coordinatorId, starts_on: history, ends_on: businessDay(30),
  });
  const training = await addOne("projects", {
    name: "Treinamento em fabricação digital", status: "planning", created_by: coordinatorId,
  });
  const fixtures = await addOne("projects", {
    name: "Gabaritos para ensaios", status: "paused", created_by: coordinatorId,
  });
  const calibration = await addOne("projects", {
    name: "Validação dimensional de peças", status: "completed", created_by: coordinatorId,
    starts_on: businessDay(-20), ends_on: history,
  });
  await add("project_members", [
    ...profiles.map((profile_id) => ({ project_id: prototype.id, profile_id })),
    { project_id: training.id, profile_id: trainee },
    { project_id: fixtures.id, profile_id: maintainer },
    { project_id: calibration.id, profile_id: researcher },
  ].map((member) => ({ ...member, added_by: coordinatorId })));
  const agency = await getOne("funding_agencies", "acronym", "FAPESP");
  const grant = await addOne("project_funding", {
    project_id: prototype.id, agency_id: agency.id, grant_name: "Auxílio fictício de prototipagem",
    starts_on: history, ends_on: businessDay(90),
  });
  await add("project_funding_items", [
    { funding_id: grant.id, category: "capital", amount: 7500, description: "Equipamentos de bancada" },
    { funding_id: grant.id, category: "custeio", amount: 2400, description: "Filamentos e acessórios" },
  ]);

  const taskFixtures = [
    { title: "Selecionar materiais do protótipo", status: "todo", priority: "normal", assignee: trainee },
    { title: "Imprimir suporte articulado", status: "in_progress", priority: "high", assignee: researcher },
    { title: "Revisar tolerâncias do gabarito", status: "review", priority: "urgent", assignee: maintainer },
    { title: "Registrar medidas da peça piloto", status: "done", priority: "low", assignee: researcher },
  ];
  for (const { assignee, ...fixture } of taskFixtures) {
    const project_id = prototype.id;
    const task = await addOne("project_tasks", {
      ...fixture, project_id, created_by: coordinatorId, due_on: fixture.status === "done" ? history : due,
    });
    const link = { project_id, task_id: task.id };
    await add("project_task_assignees", { ...link, profile_id: assignee, assigned_by: coordinatorId });
    await add("project_task_checklist_items", { ...link, title: "Conferir especificações", done: fixture.status !== "todo" });
    if (fixture.status === "in_progress") {
      await add("project_task_comments", { ...link, author_id: assignee, body: "Primeiro teste dimensional concluído." });
      await add("project_task_time_entries", {
        ...link, profile_id: assignee, phase: "work", started_at: labTime(history, "10:00"),
        ended_at: labTime(history, "10:45"), seconds: 2700,
      });
    }
  }

  const printerType = await getOne("equipment_types", "name", "Impressora 3D");
  const printer = await addOne("equipment", {
    name: "Impressora FDM Bancada 01", type_id: printerType.id, model: "FDM 220", location: "Prototipagem",
  });
  const spare = await addOne("equipment", {
    name: "Impressora FDM Bancada 02", type_id: printerType.id, model: "FDM 300", location: "Bancada técnica",
  });
  const pla = await addOne("materials", { name: "PLA de prototipagem", category: "filament", unit: "g" });
  const petg = await addOne("materials", { name: "PETG técnico", category: "filament", unit: "g" });
  await add("equipment_materials", [
    { equipment_id: printer.id, material_id: pla.id },
    { equipment_id: spare.id, material_id: pla.id },
    { equipment_id: spare.id, material_id: petg.id },
  ]);
  const spool = await addOne("material_spools", {
    material_id: pla.id, color_name: "Cinza", initial_amount: 1000, current_amount: 640,
    diameter_mm: 1.75, status: "in_use", opened_on: history, created_by: coordinatorId,
  });
  await add("material_spools", [
    { material_id: petg.id, color_name: "Preto", initial_amount: 1000, current_amount: 1000, status: "sealed" },
    { material_id: pla.id, color_name: "Branco", initial_amount: 1000, current_amount: 0, status: "empty", opened_on: history },
  ]);
  const booking = {
    equipment_id: printer.id, material_id: pla.id, project_id: prototype.id,
    project_name: prototypeName, estimated_duration_minutes: 90,
  };
  await add("equipment_bookings", [
    { ...booking, profile_id: researcher, status: "approved", approved_by: coordinatorId,
      approved_at: new Date().toISOString(), starts_at: labTime(tomorrow, "10:00"), ends_at: labTime(tomorrow, "11:30") },
    { ...booking, profile_id: trainee, status: "pending",
      starts_at: labTime(upcoming, "10:00"), ends_at: labTime(upcoming, "11:30") },
    { ...booking, profile_id: researcher, status: "completed", spool_id: spool.id, consumed_amount: 65,
      created_at: labTime(history, "09:00"), approved_at: labTime(history, "09:30"), approved_by: coordinatorId,
      starts_at: labTime(history, "10:00"), ends_at: labTime(history, "11:30"),
      released_at: labTime(history, "11:30"), release_kind: "picked_up", result_confirmed_at: labTime(history, "11:40") },
  ]);
  await add("maintenance_blocks", {
    equipment_id: printer.id, created_by: coordinatorId, reason: "Calibração preventiva",
    starts_at: labTime(upcoming, "14:00"), ends_at: labTime(upcoming, "15:30"),
  });
  const maintenance = await addOne("maintenance_requests", {
    equipment_id: spare.id, requested_by: researcher, assigned_to: maintainer, status: "waiting_part",
    description: "Extrusor apresenta alimentação irregular. Aguardando engrenagem de reposição.",
  });
  await add("maintenance_requests", {
    equipment_id: printer.id, requested_by: trainee, description: "Verificar ruído no eixo Y após a calibração.",
  });
  await add("purchase_requests", [
    { item: "Engrenagem do extrusor", estimated_amount: 180, requested_by: maintainer,
      equipment_id: spare.id, for_maintenance: true, maintenance_request_id: maintenance.id, status: "requested" },
    { item: "Filamento para protótipos", quantity: 3, estimated_amount: 330,
      requested_by: researcher, project_id: prototype.id, funding_category: "custeio", created_at: labTime(history, "09:00"),
      status: "approved", decided_by: coordinatorId, decided_at: labTime(history, "14:00") },
    { item: "Paquímetro digital", estimated_amount: 140, actual_amount: 125, requested_by: maintainer,
      project_id: calibration.id, status: "delivered", created_at: labTime(history, "09:00"),
      decided_by: coordinatorId, decided_at: labTime(history, "14:00"),
      purchased_at: labTime(history, "15:00"), delivered_at: labTime(businessDay(-2), "10:00") },
  ]);

  await result("configuração do laboratório", db.from("lab_settings").update({
    name: "Laboratório de Prototipagem Demo", acronym: "LPD", timezone: timeZone,
    privacy_contact_email: "privacidade@lab.local", workspace_capacity: 12, operating_weekdays: weekdays,
    setup_completed_at: new Date().toISOString(), created_by: coordinatorId, updated_by: coordinatorId,
  }).eq("id", true).select("id").single());
  console.log("Cenários de teste carregados no Supabase local.");
}
