// Dados de demonstração extras (SÓ para o banco local). Idempotente: usa nomes e e-mails fixos.
import { createClient } from "@supabase/supabase-js";

const PASSWORD = "Demo@12345";
const day = 86_400_000;

function at(offsetDays, hour, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, minute, 0, 0);
  return d;
}
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

export async function seedDemoExtra(environment) {
  if (!/(127\.0\.0\.1|localhost)/.test(environment.url)) throw new Error("Este seed é só para o banco local.");
  const c = createClient(environment.url, environment.serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  // Pessoas
  const people = [
    ["Ana Souza", "ana@lab.local", "researcher", "masters", "Biomecânica"],
    ["Bruno Lima", "bruno@lab.local", "researcher", "ic", "Prótese"],
    ["Carla Mendes", "carla@lab.local", "researcher", "phd", "Órtese"],
    ["Diego Alves", "diego@lab.local", "researcher", "tcc", "Eletrônica"],
    ["Elisa Rocha", "elisa@lab.local", "coordinator", "faculty", "Coordenação"],
  ];
  const { data: list } = await c.auth.admin.listUsers({ perPage: 200 });
  const ids = {};
  for (const [name, email, role, affiliation, bio] of people) {
    let user = list.users.find((u) => u.email === email);
    if (!user) user = must(await c.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true }), `usuário ${email}`).user;
    const existing = must(await c.from("profiles").select("id").eq("email", email).maybeSingle(), "perfil");
    if (!existing) {
      must(await c.from("profiles").insert({ id: user.id, auth_user_id: user.id, full_name: name, email, role, academic_affiliation: affiliation, bio, is_active: true, requires_booking_approval: role !== "coordinator", weekly_workload_hours: 20 }), `perfil ${email}`);
    }
    must(await c.from("profile_private_data").upsert({ profile_id: user.id }, { onConflict: "profile_id" }), `dados privados ${email}`);
    ids[email] = user.id;
  }
  const admin = must(await c.from("profiles").select("id").eq("email", "admin@lab.local").single(), "admin").id;
  const [ana, bruno, carla, diego, elisa] = ["ana", "bruno", "carla", "diego", "elisa"].map((n) => ids[`${n}@lab.local`]);

  // Disponibilidade
  for (const p of [ana, bruno, carla, diego]) {
    for (const [weekday, from, to, mode] of [[1, "09:00", "12:00", "onsite"], [2, "13:30", "17:30", "onsite"], [4, "09:00", "12:00", "remote"]]) {
      await c.from("availability_slots").upsert({ profile_id: p, weekday, starts_at: from, ends_at: to, work_mode: mode }, { onConflict: "profile_id,weekday,starts_at,ends_at" });
    }
  }

  // Materiais
  const materials = {};
  for (const [name, category] of [["PLA Preto", "filament"], ["PETG Transparente", "filament"], ["TPU Flexível", "filament"], ["Resina Standard", "resin"]]) {
    materials[name] = must(await c.from("materials").upsert({ name, category, is_active: true }, { onConflict: "name" }).select("id").single(), `material ${name}`).id;
  }

  // Equipamentos
  const types = Object.fromEntries(must(await c.from("equipment_types").select("id,name"), "tipos").map((t) => [t.name, t.id]));
  const equipmentDefs = [
    ["Bambu Lab H2S", "H2S", "Bancada A", "active", "Impressora 3D"],
    ["Prusa MK4", "MK4", "Bancada A", "active", "Impressora 3D"],
    ["Ender 3 V2", "Ender 3 V2", "Bancada B", "active", "Impressora 3D"],
    ["Impressora de resina Mars", "Elegoo Mars 4", "Sala limpa", "maintenance", "Impressora 3D"],
    ["Scanner Einscan", "Einscan SP", "Bancada C", "active", "Scanner 3D"],
    ["Cortadora a laser CO2", "60W", "Oficina", "active", "Cortadora a laser"],
    ["Estação de solda", "Hakko FX-888D", "Eletrônica", "active", "Bancada e ferramentas"],
    ["Notebook de modelagem", "Dell Precision", "Sala 2", "stopped", "Computador"],
  ];
  const eq = {};
  for (const [name, model, location, status, type] of equipmentDefs) {
    eq[name] = must(await c.from("equipment").upsert({ name, model, location, status, type_id: types[type] }, { onConflict: "name" }).select("id").single(), `equipamento ${name}`).id;
    if (type === "Impressora 3D") {
      for (const m of Object.values(materials)) await c.from("equipment_materials").upsert({ equipment_id: eq[name], material_id: m });
    }
  }
  const h2s = eq["Bambu Lab H2S"], mk4 = eq["Prusa MK4"], ender = eq["Ender 3 V2"], scanner = eq["Scanner Einscan"], laser = eq["Cortadora a laser CO2"];

  // Projetos
  const projectDefs = [
    ["Órtese de mão 3D", "Órteses personalizadas impressas para reabilitação", "active", ana],
    ["Prótese de baixo custo", "Prótese transradial de baixo custo", "active", bruno],
    ["Embrapii – peças H2S", "Produção de peças em parceria com a Embrapii", "active", carla],
    ["Ensino de modelagem 3D", "Disciplina e oficinas de CAD", "planning", elisa],
    ["Exoesqueleto de punho", "Projeto finalizado em 2025", "completed", diego],
    ["Scanner portátil (legado)", "Projeto antigo arquivado", "archived", admin],
  ];
  const projects = {};
  for (const [name, description, status, owner] of projectDefs) {
    let row = must(await c.from("projects").select("id").eq("name", name).maybeSingle(), "projeto");
    if (!row) row = must(await c.from("projects").insert({ name, description, status, created_by: admin, starts_on: "2026-01-15" }).select("id").single(), `projeto ${name}`);
    projects[name] = row.id;
    const kind = name.startsWith("Ensino") ? "teaching" : name.startsWith("Scanner") || name.startsWith("Exoesqueleto") ? "extension" : "research";
    await c.from("projects").update({ kind }).eq("id", row.id).is("kind", null);
    for (const p of [owner, ana]) await c.from("project_members").upsert({ project_id: row.id, profile_id: p }, { onConflict: "project_id,profile_id" });
  }
  const pOrtese = projects["Órtese de mão 3D"], pProt = projects["Prótese de baixo custo"], pEmb = projects["Embrapii – peças H2S"];

  // Atividades (tarefas)
  const taskDefs = [
    [pOrtese, "Modelar órtese tamanho M", "done", "high"], [pOrtese, "Imprimir 5 unidades em TPU", "in_progress", "high"],
    [pOrtese, "Testar com pacientes voluntários", "todo", "normal"], [pOrtese, "Ajustar fecho de velcro", "review", "low"],
    [pProt, "Revisar encaixe do soquete", "in_progress", "urgent"], [pProt, "Comprar servomotores", "todo", "normal"],
    [pProt, "Relatório parcial", "todo", "low"], [pEmb, "Validar perfil de impressão PETG", "review", "high"],
    [pEmb, "Imprimir lote 1 (20 peças)", "in_progress", "urgent"], [pEmb, "Inspeção dimensional", "todo", "normal"],
    [projects["Ensino de modelagem 3D"], "Preparar aula 1", "todo", "normal"], [projects["Ensino de modelagem 3D"], "Montar apostila", "done", "low"],
  ];
  for (const [i, [project_id, title, status, priority]] of taskDefs.entries()) {
    const exists = must(await c.from("project_tasks").select("id").eq("project_id", project_id).eq("title", title).maybeSingle(), "tarefa");
    if (!exists) must(await c.from("project_tasks").insert({ project_id, title, status, priority, position: i, created_by: ana, due_on: at(3 + i, 12).toISOString().slice(0, 10), completed_at: status === "done" ? new Date().toISOString() : null }), `tarefa ${title}`);
  }

  // Bolsas
  const { data: gr } = await c.from("profile_funding_grants").select("id").eq("profile_id", ana).limit(1);
  if (!gr?.length) await c.from("profile_funding_grants").insert({ profile_id: ana, agency: "fap", grant_name: "Mestrado FAPESP", weekly_hours: 20, monthly_value: 2500, project_id: pOrtese, start_date: "2026-03-01", end_date: "2027-02-28" });

  // Reservas (sem sobreposição por equipamento)
  const rows = [];
  const add = (equipment_id, profile_id, project, start, minutes, status, extra = {}) => rows.push({
    equipment_id, profile_id, project_id: projects[project], project_name: project, starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + minutes * 60000).toISOString(), estimated_duration_minutes: minutes, status, ...extra,
  });
  const mat = materials["PLA Preto"], tpu = materials["TPU Flexível"], petg = materials["PETG Transparente"];
  add(h2s, carla, "Embrapii – peças H2S", at(-6, 9), 360, "completed", { material_id: petg, notes: "Lote piloto de suportes", result_confirmed_at: at(-6, 16).toISOString() });
  add(h2s, carla, "Embrapii – peças H2S", at(-3, 9), 480, "failed", { material_id: petg, notes: "Lote 1 – peças 1 a 10", failure_reason: "print", failure_notes: "Descolou da mesa no meio da impressão", result_confirmed_at: at(-3, 18).toISOString() });
  add(h2s, carla, "Embrapii – peças H2S", at(0, 8), 600, "in_progress", { material_id: petg, notes: "Lote 2 – peças 11 a 20" });
  add(h2s, carla, "Embrapii – peças H2S", at(2, 9), 540, "approved", { material_id: petg, notes: "Lote 3" });
  add(mk4, ana, "Órtese de mão 3D", at(-4, 10), 180, "completed", { material_id: tpu, notes: "Órtese M – protótipo 1", result_confirmed_at: at(-4, 14).toISOString() });
  // Aguardam resultado informado pela dona (testa o item 8):
  add(mk4, ana, "Órtese de mão 3D", at(-1, 9), 150, "completed", { material_id: tpu, notes: "Órtese M – protótipo 2 (TPU)", release_kind: "unreported", released_by: bruno, released_at: at(-1, 12).toISOString() });
  add(mk4, ana, "Órtese de mão 3D", at(-1, 14), 120, "completed", { material_id: mat, notes: "Fecho de velcro", release_kind: "picked_up", released_by: elisa, released_at: at(-1, 16).toISOString(), pickup_location: "Gaveta 2" });
  add(mk4, ana, "Órtese de mão 3D", at(1, 9), 240, "pending", { material_id: tpu, notes: "Órtese M – versão final" });
  add(mk4, bruno, "Prótese de baixo custo", at(3, 13), 300, "approved", { material_id: mat, notes: "Dedos da prótese" });
  add(ender, bruno, "Prótese de baixo custo", at(0, 14), 120, "approved", { material_id: mat, notes: "Peças de teste" });
  add(ender, diego, "Ensino de modelagem 3D", at(1, 10), 90, "pending", { material_id: mat, notes: "Exemplos para aula" });
  add(ender, diego, "Ensino de modelagem 3D", at(-2, 10), 60, "rejected", { notes: "Sem material", rejected_reason: "Sem filamento disponível", rejected_at: new Date().toISOString() });
  add(ender, bruno, "Prótese de baixo custo", at(4, 9), 120, "cancelled", { notes: "Cancelada pelo solicitante", cancelled_at: new Date().toISOString(), cancelled_by: bruno });
  add(scanner, ana, "Órtese de mão 3D", at(1, 15), 60, "approved", { notes: "Escaneamento de mão" });
  add(laser, diego, "Ensino de modelagem 3D", at(2, 14), 90, "pending", { notes: "Corte de gabaritos em MDF" });
  for (const r of rows) {
    const ex = must(await c.from("equipment_bookings").select("id").eq("equipment_id", r.equipment_id).eq("starts_at", r.starts_at).maybeSingle(), "reserva");
    if (!ex) must(await c.from("equipment_bookings").insert(r), `reserva ${r.notes}`);
  }

  // Bloqueio de manutenção
  const mb = at(5, 8);
  const ex = must(await c.from("maintenance_blocks").select("id").eq("equipment_id", mk4).eq("starts_at", mb.toISOString()).maybeSingle(), "bloqueio");
  if (!ex) must(await c.from("maintenance_blocks").insert({ equipment_id: mk4, created_by: admin, starts_at: mb.toISOString(), ends_at: new Date(mb.getTime() + 4 * 3600000).toISOString(), reason: "Troca de bico e calibração" }), "bloqueio");

  // Sugestões
  const fb = [
    ["suggestion", ana, "Seria bom ter foto do equipamento no card.", "new"],
    ["bug", bruno, "Ao salvar o perfil o botão ficou escondido atrás do botão de sugestões.", "seen"],
    ["suggestion", carla, "Reservar a H2S por vários dias para o projeto da Embrapii.", "planned"],
    ["other", diego, "Sugestão de projeto: Robô seguidor de linha (disciplina de eletrônica).", "new"],
    ["suggestion", ana, "Permitir colar imagem com Ctrl+V.", "done"],
    ["bug", elisa, "Aviso de resultado não mostra qual impressão.", "new"],
  ];
  for (const [kind, created_by, message, status] of fb) {
    const e = must(await c.from("feedback_reports").select("id").eq("message", message).maybeSingle(), "sugestão");
    if (!e) must(await c.from("feedback_reports").insert({ kind, created_by, message, status, page_path: "/" }), "sugestão");
  }

  // Sugestões de projeto e de habilidade pendentes (a coordenação revisa em Projetos e Habilidades)
  const catalog = [
    ["project", "Robô seguidor de linha", "Projeto da disciplina de eletrônica com carrinho autônomo.", "teaching", diego],
    ["project", "Luva sensorizada para reabilitação", "Luva com sensores flexíveis para acompanhar a evolução de pacientes.", "research", bruno],
    ["skill", "Soldagem de componentes SMD", "Solda de componentes de montagem em superfície com ar quente.", null, diego],
    ["skill", "Modelagem em Fusion 360", "Modelagem paramétrica de peças para impressão 3D.", null, ana],
  ];
  for (const [kind, name, description, project_kind, created_by] of catalog) {
    const e = must(await c.from("catalog_suggestions").select("id").eq("kind", kind).eq("name", name).maybeSingle(), "sugestão de catálogo");
    if (!e) must(await c.from("catalog_suggestions").insert({ kind, name, description, project_kind, created_by }), "sugestão de catálogo");
  }

  console.log(`Seed extra concluído. Logins de teste (senha ${PASSWORD}): ana@, bruno@, carla@, diego@ (pesquisadores) e elisa@ (coordenadora), todos @lab.local.`);
}
