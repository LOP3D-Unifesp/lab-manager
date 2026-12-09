import { describe, expect, it } from "vitest";

import {
  reservaExigeAprovacao,
  calcularDuracaoMinutos,
  buildLabScheduleTimeline,
  criarDataLocalSegura,
  criarDataNoFuso,
  getDataNoFuso,
  somarDias,
  describeFailure,
  getAcoesDaReserva,
  getOpcoesDeExtensao,
  getHorarioNoFuso,
  findConflictingBooking,
  getAwaitingSpan,
  getDayTimelineRange,
  getInicioAgora,
  getDiaSemanaNoFuso,
  comFimReal,
  getTituloReserva,
  getPeriodoProgramadoEReal,
  getMinutesInDay,
  isAwaitingCompletion,
  groupBookingsByEquipmentAndDay,
  mergePresence,
  findConflictingMaintenanceBlock,
  getClasseContador,
  getCorDia,
  getDiaAbreviado,
  getDuracaoPeriodoEmHoras,
  getFundingAgencyLabel,
  getMensagemErroReserva,
  equipmentUsesMaterial,
  getRoleLabel,
  getSlotColorClassName,
  emptyGrant,
  fundingAgencyOptions,
  getEffectiveWeeklyHours,
  isGrantActive,
  validateContractFile,
  validateGrant,
  getTotalWeeklyGrantHours,
  getWorkModeLabel,
  formatSchedulePeriod,
  getScheduleSortOrder,
  getProximosStatusReserva,
  intervalosSeCruzam,
  isSameSlot,
  normalizarCpf,
  normalizarTextoOpcional,
  equipmentAcceptsMaterial,
  reservaApareceNaAgenda,
  reservaBloqueiaHorario,
  reservaPodeSerCancelada,
  reservaPodeSerEditada,
  splitName,
  validarLattes,
  type MaintenanceBlock,
  type EquipmentBooking,
  type FundingGrant,
  type LabScheduleBreakItem,
  type LabSchedulePeriodItem,
} from "./domain";

function grant(overrides: Partial<FundingGrant> = {}): FundingGrant {
  return { ...emptyGrant(), ...overrides };
}

function booking(status: EquipmentBooking["status"], overrides: Partial<EquipmentBooking> = {}): EquipmentBooking {
  return {
    id: "booking",
    equipment_id: "equipment",
    profile_id: "profile",
    material_id: "material",
    spool_id: null,
    consumed_amount: null,
    project_id: null,
    project_name: "Projeto",
    failure_reason: null,
    failure_notes: null,
    retry_of: null,
    print_minutes: null,
    setup_minutes: null,
    buffer_minutes: null,
    cooldown_minutes: null,
    pickup_location: null,
    release_kind: null,
    released_by: null,
    released_at: null,
    updated_at: "2030-01-01T00:00:00Z",
    print_title: null,
    result_confirmed_at: null,
    expected_free_at: null,
    cancel_reason: null,
    starts_at: "2030-01-01T10:00:00Z",
    ends_at: "2030-01-01T11:00:00Z",
    estimated_duration_minutes: 60,
    status,
    notes: null,
    cancelled_at: null,
    cancelled_by: null,
    rejected_reason: null,
    rejected_at: null,
    rejected_by: null,
    approved_at: null,
    approved_by: null,
    ...overrides,
  };
}

function maintenanceBlock(overrides: Partial<MaintenanceBlock> = {}): MaintenanceBlock {
  return {
    id: "block",
    equipment_id: "equipment",
    created_by: "coordinator",
    starts_at: "2030-01-01T10:00:00Z",
    ends_at: "2030-01-01T11:00:00Z",
    reason: "Manutencao preventiva",
    notes: null,
    created_at: "2030-01-01T00:00:00Z",
    updated_at: "2030-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("regras de data e duracao", () => {
  it("aceita data local valida e rejeita datas impossiveis", () => {
    const valid = criarDataLocalSegura("2028-02-29", "13:30");
    expect(valid?.getFullYear()).toBe(2028);
    expect(valid?.getMonth()).toBe(1);
    expect(valid?.getDate()).toBe(29);
    expect(criarDataLocalSegura("2027-02-29", "13:30")).toBeNull();
    expect(criarDataLocalSegura("2028-02-29", "24:00")).toBeNull();
  });

  it("limita duracoes a incrementos de 30 minutos entre 30 minutos e 24 horas", () => {
    expect(calcularDuracaoMinutos("0.5")).toBe(30);
    expect(calcularDuracaoMinutos("24")).toBe(1440);
    expect(calcularDuracaoMinutos("0.25")).toBeNull();
    expect(calcularDuracaoMinutos("24.5")).toBeNull();
    expect(calcularDuracaoMinutos("invalido")).toBeNull();
  });

  it("interpreta data e horario no fuso do laboratorio", () => {
    const saoPaulo = criarDataNoFuso("2030-01-01", "10:00", "America/Sao_Paulo");
    expect(saoPaulo?.toISOString()).toBe("2030-01-01T13:00:00.000Z");

    const toquio = criarDataNoFuso("2030-01-01", "10:00", "Asia/Tokyo");
    expect(toquio?.toISOString()).toBe("2030-01-01T01:00:00.000Z");

    expect(criarDataNoFuso("2030-01-01", "24:00", "America/Sao_Paulo")).toBeNull();
    expect(criarDataNoFuso("data-invalida", "10:00", "America/Sao_Paulo")).toBeNull();
  });

  it("extrai data e horario de um instante no fuso informado", () => {
    const instante = new Date("2030-01-01T13:00:00.000Z");
    expect(getDataNoFuso(instante, "America/Sao_Paulo")).toBe("2030-01-01");
    expect(getHorarioNoFuso(instante, "America/Sao_Paulo")).toBe("10:00");
    expect(getDataNoFuso(instante, "Asia/Tokyo")).toBe("2030-01-01");
    expect(getHorarioNoFuso(instante, "Asia/Tokyo")).toBe("22:00");
  });

});

describe("regras de dominio", () => {
  it("separa primeiro nome e sobrenome", () => {
    expect(splitName("  Ada Lovelace  ")).toEqual({ firstName: "Ada", lastName: "Lovelace" });
    expect(splitName("Pelé")).toEqual({ firstName: "Pelé", lastName: "" });
  });

  it("formata o turno em uma unica representacao", () => {
    expect(formatSchedulePeriod("13:30:00", "15:30:00")).toBe("13h30–15h30");
    expect(formatSchedulePeriod("08:00:00", "10:00:00")).toBe("8h–10h");
  });

  it("calcula a ordenacao tecnica a partir do horario inicial", () => {
    expect(getScheduleSortOrder("08:00")).toBe(480);
    expect(getScheduleSortOrder("13:30:00")).toBe(810);
  });

  it("intercala turnos e intervalos sem transformar intervalos em turnos", () => {
    const periods: LabSchedulePeriodItem[] = [
      { kind: "period", id: "afternoon", starts_at: "13:30", ends_at: "15:30", label: "13h30–15h30", horario: "13h30–15h30" },
      { kind: "period", id: "morning", starts_at: "10:00", ends_at: "12:00", label: "10h–12h", horario: "10h–12h" },
      { kind: "period", id: "evening", starts_at: "19:00", ends_at: "21:00", label: "19h–21h", horario: "19h–21h" },
    ];
    const breaks: LabScheduleBreakItem[] = [
      { kind: "break", id: "dinner", label: "Jantar", starts_at: "17:30", ends_at: "19:00", horario: "17h30–19h" },
      { kind: "break", id: "lunch", label: "Almoço", starts_at: "12:00", ends_at: "13:30", horario: "12h–13h30" },
    ];

    const timeline = buildLabScheduleTimeline(periods, breaks);

    expect(timeline.map((item) => item.id)).toEqual(["morning", "lunch", "afternoon", "dinner", "evening"]);
    expect(periods).toHaveLength(3);
    expect(timeline.filter((item) => item.kind === "break")).toHaveLength(2);
  });

  it("exibe a agência de fomento conhecida ou informada manualmente", () => {
    expect(getFundingAgencyLabel("cnpq")).toBe("CNPq");
    expect(getFundingAgencyLabel("other", "Fundação Local")).toBe("Fundação Local");
    expect(getFundingAgencyLabel(null)).toBeNull();
  });

  it("tira o SUS das agências (as bolsas são pagas pela FAP) e mostra o SUS antigo como FAP", () => {
    expect(fundingAgencyOptions.map((option) => option.value)).not.toContain("sus");
    expect(getFundingAgencyLabel("sus")).toBe("FAP");
  });

  it("soma a carga horária semanal só das bolsas vigentes", () => {
    const today = "2026-11-25";
    expect(
      getTotalWeeklyGrantHours(
        [
          grant({ weekly_hours: 12, start_date: "2026-01-01", end_date: "2026-12-31" }),
          grant({ agency: "fapesp", weekly_hours: 8 }),
          grant({ weekly_hours: 20, start_date: "2025-01-01", end_date: "2025-12-31" }),
          grant({ weekly_hours: 6, start_date: "2027-01-01", end_date: "2027-12-31" }),
        ],
        today,
      ),
    ).toBe(20);
    expect(getTotalWeeklyGrantHours([grant({ weekly_hours: null })], today)).toBe(0);
    expect(getTotalWeeklyGrantHours([], today)).toBe(0);
  });

  it("sabe se a bolsa está vigente na data", () => {
    expect(isGrantActive({ start_date: "2026-11-25", end_date: "2026-11-25" }, "2026-11-25")).toBe(true);
    expect(isGrantActive({ start_date: "2026-11-26", end_date: null }, "2026-11-25")).toBe(false);
    expect(isGrantActive({ start_date: null, end_date: "2026-11-24" }, "2026-11-25")).toBe(false);
    expect(isGrantActive({ start_date: null, end_date: null }, "2026-11-25")).toBe(true);
  });

  it("usa a soma das bolsas vigentes e, sem elas, a carga informada à mão", () => {
    const today = "2026-11-25";
    const grants = [grant({ weekly_hours: 20 })];
    expect(getEffectiveWeeklyHours(grants, "12", today)).toBe(20);
    expect(getEffectiveWeeklyHours([], "12", today)).toBe(12);
    expect(getEffectiveWeeklyHours([], "", today)).toBe(0);
    expect(getEffectiveWeeklyHours([], "abc", today)).toBe(0);
    expect(getEffectiveWeeklyHours([grant({ weekly_hours: 20, end_date: "2026-01-01" })], "10", today)).toBe(10);
  });

  it("aceita como termo só PDF de até 10 MB", () => {
    const mb = 1024 * 1024;
    expect(validateContractFile({ type: "application/pdf", name: "termo.pdf", size: 2 * mb })).toBeNull();
    expect(validateContractFile({ type: "", name: "Termo.PDF", size: mb })).toBeNull();
    expect(validateContractFile({ type: "application/pdf", name: "termo.pdf", size: 10 * mb })).toBeNull();
    expect(validateContractFile({ type: "application/pdf", name: "termo.pdf", size: 10 * mb + 1 })).toBe("size");
    expect(validateContractFile({ type: "image/png", name: "termo.png", size: mb })).toBe("type");
    expect(validateContractFile({ type: "", name: "termo.docx", size: mb })).toBe("type");
  });

  it("valida os campos que a bolsa exige; só o número do processo é opcional", () => {
    const ok = grant({ project_id: "p1", monthly_value: 700, start_date: "2026-03-01", end_date: "2027-02-28", weekly_hours: 20 });
    expect(validateGrant(ok)).toBeNull();
    expect(validateGrant({ ...ok, process_number: "2025/12345-6" })).toBeNull();
    expect(validateGrant({ ...ok, project_id: null })).toBe("project");
    expect(validateGrant({ ...ok, project_id: null, suggested_project_name: "  " })).toBe("project");
    expect(validateGrant({ ...ok, project_id: null, suggested_project_name: "Robô seguidor" })).toBeNull();
    expect(validateGrant({ ...ok, monthly_value: null })).toBe("monthlyValue");
    expect(validateGrant({ ...ok, monthly_value: -1 })).toBe("monthlyValue");
    expect(validateGrant({ ...ok, start_date: null })).toBe("startDate");
    expect(validateGrant({ ...ok, end_date: null })).toBe("endDate");
    expect(validateGrant({ ...ok, end_date: "2026-02-01" })).toBe("dateOrder");
    expect(validateGrant({ ...ok, weekly_hours: null })).toBe("weeklyHours");
    expect(validateGrant({ ...ok, weekly_hours: 61 })).toBe("weeklyHours");
    expect(validateGrant({ ...ok, agency: "other", agency_other: " " })).toBe("agency");
  });

  it.each(["pending", "approved", "in_progress"] as const)(
    "%s bloqueia o horario",
    (status) => expect(reservaBloqueiaHorario(booking(status))).toBe(true),
  );

  it.each(["completed", "cancelled", "rejected", "failed"] as const)(
    "%s libera o horario",
    (status) => expect(reservaBloqueiaHorario(booking(status))).toBe(false),
  );

  it.each(["pending", "approved", "in_progress", "completed", "failed"] as const)(
    "%s permanece na agenda do dia",
    (status) => expect(reservaApareceNaAgenda(booking(status))).toBe(true),
  );

  it.each(["cancelled", "rejected"] as const)(
    "%s sai da agenda do dia",
    (status) => expect(reservaApareceNaAgenda(booking(status))).toBe(false),
  );

  it("cancelada depois de começar continua na agenda até o cancelamento", () => {
    const iniciada = { ...booking("cancelled"), starts_at: "2030-01-01T10:00:00Z", cancelled_at: "2030-01-01T10:30:00Z" };
    expect(reservaApareceNaAgenda(iniciada)).toBe(true);
  });

  it("permite cancelar reservas pendentes, aprovadas ou em andamento", () => {
    expect(reservaPodeSerCancelada(booking("pending"))).toBe(true);
    expect(reservaPodeSerCancelada(booking("approved"))).toBe(true);
    expect(reservaPodeSerCancelada(booking("in_progress"))).toBe(true);
    expect(reservaPodeSerCancelada(booking("completed"))).toBe(false);
  });

  it("permite editar somente reservas pendentes ou aprovadas", () => {
    expect(reservaPodeSerEditada(booking("pending"))).toBe(true);
    expect(reservaPodeSerEditada(booking("approved"))).toBe(true);
    expect(reservaPodeSerEditada(booking("in_progress"))).toBe(false);
    expect(reservaPodeSerEditada(booking("cancelled"))).toBe(false);
  });

  it("define as transicoes operacionais sem reabrir estados terminais", () => {
    expect(getProximosStatusReserva("pending")).toEqual(["approved", "rejected", "cancelled"]);
    expect(getProximosStatusReserva("approved")).toEqual(["in_progress", "cancelled"]);
    expect(getProximosStatusReserva("in_progress")).toEqual(["completed", "failed", "cancelled"]);
    expect(getProximosStatusReserva("rejected")).toEqual([]);
    expect(getProximosStatusReserva("completed")).toEqual([]);
  });
});

describe("conflitos de reserva e manutencao", () => {
  it("detecta intervalos que se cruzam e libera intervalos adjacentes", () => {
    const inicio = new Date("2030-01-01T10:00:00Z");
    const fim = new Date("2030-01-01T11:00:00Z");

    expect(intervalosSeCruzam(inicio, fim, new Date("2030-01-01T10:30:00Z"), new Date("2030-01-01T11:30:00Z"))).toBe(true);
    expect(intervalosSeCruzam(inicio, fim, new Date("2030-01-01T11:00:00Z"), new Date("2030-01-01T12:00:00Z"))).toBe(false);
    expect(intervalosSeCruzam(inicio, fim, new Date("2030-01-01T09:00:00Z"), new Date("2030-01-01T10:00:00Z"))).toBe(false);
  });

  it("verifica se a impressora aceita o material informado", () => {
    const equipmentMaterials = [{ equipment_id: "equipment-a", material_id: "pla" }];

    expect(equipmentAcceptsMaterial(equipmentMaterials, "equipment-a", "pla")).toBe(true);
    expect(equipmentAcceptsMaterial(equipmentMaterials, "equipment-a", "petg")).toBe(false);
    expect(equipmentAcceptsMaterial(equipmentMaterials, "equipment-b", "pla")).toBe(false);
  });

  it("encontra reserva conflitante ignorando a reserva em edicao e estados terminais", () => {
    const inicio = new Date("2030-01-01T10:00:00Z");
    const fim = new Date("2030-01-01T11:00:00Z");
    const conflitante = booking("approved", { id: "outra" });
    const emEdicao = booking("approved", { id: "editando" });
    const finalizada = booking("completed", { id: "finalizada" });

    expect(findConflictingBooking([conflitante, emEdicao, finalizada], inicio, fim, "editando")).toBe(conflitante);
    expect(findConflictingBooking([emEdicao], inicio, fim, "editando")).toBeNull();
    expect(findConflictingBooking([finalizada], inicio, fim, null)).toBeNull();
  });

  it("encontra bloqueio de manutencao que cruza o horario selecionado", () => {
    const inicio = new Date("2030-01-01T10:00:00Z");
    const fim = new Date("2030-01-01T11:00:00Z");
    const bloqueio = maintenanceBlock({ id: "bloqueio", starts_at: "2030-01-01T10:30:00Z", ends_at: "2030-01-01T12:00:00Z" });

    expect(findConflictingMaintenanceBlock([bloqueio], inicio, fim)).toBe(bloqueio);
    expect(findConflictingMaintenanceBlock([], inicio, fim)).toBeNull();
  });

  it("anda um dia para a frente e para trás, inclusive na virada do mês e do ano", () => {
    expect(somarDias("2026-11-30", 1)).toBe("2026-12-01");
    expect(somarDias("2027-01-01", -1)).toBe("2026-12-31");
    expect(somarDias("2028-02-28", 1)).toBe("2028-02-29");
  });

  it("deixa quem reservou conduzir só a própria reserva, sem botão de iniciar", () => {
    const inicio = new Date("2030-01-01T12:00:00Z");
    const base = { profile_id: "dono", starts_at: inicio.toISOString() };
    const antes = new Date("2030-01-01T09:00:00Z");
    expect(getAcoesDaReserva({ ...base, status: "approved" }, "dono", false, antes)).toEqual([]);
    expect(getAcoesDaReserva({ ...base, status: "approved" }, "dono", false, new Date("2030-01-01T11:30:00Z"))).toEqual([]);
    expect(getAcoesDaReserva({ ...base, status: "approved" }, "outra", true, inicio)).toEqual([]);
    expect(getAcoesDaReserva({ ...base, status: "in_progress" }, "dono", false, inicio)).toEqual(["completed", "failed"]);
    expect(getAcoesDaReserva({ ...base, status: "in_progress" }, "outra", false, inicio)).toEqual([]);
    expect(getAcoesDaReserva({ ...base, status: "pending" }, "dono", false, inicio)).toEqual([]);
    expect(getAcoesDaReserva({ ...base, status: "pending" }, "outra", true, antes)).toEqual(["approved", "rejected"]);
  });

  it("descreve o motivo da falha", () => {
    expect(describeFailure({ status: "failed", failure_reason: "machine", failure_notes: "bico entupido" })).toBe("Problema no equipamento · bico entupido");
    expect(describeFailure({ status: "failed", failure_reason: null, failure_notes: null })).toBeNull();
    expect(describeFailure({ status: "completed", failure_reason: "print", failure_notes: null })).toBeNull();
  });

  it("oferece mais tempo até a próxima reserva, contando de agora quando o horário já passou", () => {
    const atual = booking("in_progress", { id: "a", starts_at: "2030-01-01T10:00:00Z", ends_at: "2030-01-01T11:00:00Z", estimated_duration_minutes: 60 });
    const seguinte = booking("approved", { id: "b", starts_at: "2030-01-01T13:00:00Z", ends_at: "2030-01-01T14:00:00Z" });

    const noPrazo = getOpcoesDeExtensao(atual, [atual, seguinte], [], new Date("2030-01-01T10:30:00Z"));
    expect(noPrazo.opcoes.map((o) => [o.extraMinutes, o.allowed])).toEqual([[30, true], [60, true], [120, true], [240, false]]);
    expect(noPrazo.proximo?.id).toBe("b");

    const atrasada = getOpcoesDeExtensao(atual, [atual, seguinte], [], new Date("2030-01-01T12:10:00Z"));
    expect(atrasada.opcoes[0]).toEqual({ extraMinutes: 120, endsAt: "2030-01-01T13:00:00.000Z", allowed: true });
    expect(atrasada.opcoes[1].allowed).toBe(false);

    const quaseNoLimite = { ...atual, estimated_duration_minutes: 43140 };
    expect(getOpcoesDeExtensao(quaseNoLimite, [], [], new Date("2030-01-01T10:30:00Z")).opcoes.map((o) => o.extraMinutes)).toEqual([30, 60]);
  });

  it("traduz erros conhecidos do backend em mensagens para o usuario", () => {
    expect(getMensagemErroReserva(new Error("booking_conflict"))).toBe("O equipamento já possui uma reserva nesse intervalo.");
    expect(getMensagemErroReserva(new Error("maintenance_conflict"))).toBe("O equipamento está em manutenção nesse intervalo.");
    expect(getMensagemErroReserva(new Error("incompatible_material"))).toBe("O material selecionado não é compatível com o equipamento.");
    expect(getMensagemErroReserva(new Error("material_required"))).toBe("Escolha o material da impressão.");
    expect(getMensagemErroReserva(new Error("equipment_unavailable"))).toBe("O equipamento selecionado não está ativo.");
    expect(getMensagemErroReserva(new Error("coordinator_required"))).toBe("Apenas o coordenador pode realizar essa operação.");
    expect(getMensagemErroReserva(new Error("booking_not_started"))).toBe("A reserva ainda não começou; aguarde o horário de início.");
    expect(getMensagemErroReserva(new Error("erro desconhecido"))).toBe("erro desconhecido");
    expect(getMensagemErroReserva("erro sem instancia")).toBe("erro sem instancia");
  });
});

describe("equipamentos", () => {
  const base = { id: "e", name: "E", model: null, location: null, status: "active" as const, notes: null, type_id: "t", asset_tag: null, created_at: "", updated_at: "" };

  it("só pede material para equipamento de tipo que usa material", () => {
    expect(equipmentUsesMaterial({ ...base, type: { id: "t", name: "Impressora 3D", uses_material: true, is_active: true } })).toBe(true);
    expect(equipmentUsesMaterial({ ...base, type: { id: "t", name: "Scanner 3D", uses_material: false, is_active: true } })).toBe(false);
    expect(equipmentUsesMaterial({ ...base, type: null })).toBe(false);
    expect(equipmentUsesMaterial(undefined)).toBe(false);
  });
});

describe("perfil e agenda", () => {
  it("traduz o papel do usuario", () => {
    expect(getRoleLabel("coordinator")).toBe("Coordenador");
    expect(getRoleLabel("researcher")).toBe("Pesquisador");
  });

  it("normaliza texto opcional removendo espacos e strings vazias", () => {
    expect(normalizarTextoOpcional("  Olá  ")).toBe("Olá");
    expect(normalizarTextoOpcional("   ")).toBeNull();
    expect(normalizarTextoOpcional("")).toBeNull();
  });

  it("normaliza CPF mantendo somente digitos", () => {
    expect(normalizarCpf("111.222.333-44")).toBe("11122233344");
    expect(normalizarCpf("   ")).toBeNull();
    expect(normalizarCpf("")).toBeNull();
  });

  it("valida URL do Lattes aceitando apenas http(s) ou vazio", () => {
    expect(validarLattes(null)).toBe(true);
    expect(validarLattes("https://lattes.cnpq.br/123")).toBe(true);
    expect(validarLattes("http://lattes.cnpq.br/123")).toBe(true);
    expect(validarLattes("ftp://lattes.cnpq.br/123")).toBe(false);
    expect(validarLattes("nao e uma url")).toBe(false);
  });

  it("traduz o modo de trabalho do slot de disponibilidade", () => {
    expect(getWorkModeLabel("onsite")).toBe("Presencial");
    expect(getWorkModeLabel("remote")).toBe("Home office");
    expect(getWorkModeLabel("aula")).toBe("Aula");
    expect(getWorkModeLabel(undefined)).toBe("-");
  });

  it("associa uma classe de cor a cada modo de trabalho", () => {
    expect(getSlotColorClassName("onsite")).toContain("success");
    expect(getSlotColorClassName("remote")).toContain("primary");
    expect(getSlotColorClassName("aula")).toContain("warning");
    expect(getSlotColorClassName(undefined)).toContain("border-border");
  });

  it("calcula a duracao em horas de um periodo cadastrado", () => {
    const periodos = [{ id: "manha", starts_at: "08:00", ends_at: "10:00" }];

    expect(getDuracaoPeriodoEmHoras("manha", periodos)).toBe(2);
    expect(getDuracaoPeriodoEmHoras("inexistente", periodos)).toBe(0);
  });

  it("abrevia o nome do dia da semana", () => {
    expect(getDiaAbreviado("Segunda")).toBe("Seg");
    expect(getDiaAbreviado("Sábado")).toBe("Sáb");
  });

  it("alterna a cor de fundo do dia par/impar na agenda", () => {
    expect(getCorDia(1)).toContain("sky");
    expect(getCorDia(2)).toContain("white");
  });

  it("escala a classe do contador de ocupacao conforme o total", () => {
    expect(getClasseContador(0)).toContain("border-border");
    expect(getClasseContador(3)).toContain("success");
    expect(getClasseContador(7)).toContain("warning");
    expect(getClasseContador(9)).toContain("danger");
  });

  it("compara slots de agenda pelo dia da semana e periodo", () => {
    expect(isSameSlot({ weekday: 1, periodo: "manha" }, { weekday: 1, periodo: "manha" })).toBe(true);
    expect(isSameSlot({ weekday: 1, periodo: "manha" }, { weekday: 1, periodo: "tarde" })).toBe(false);
    expect(isSameSlot({ weekday: 1, periodo: "manha" }, { weekday: 2, periodo: "manha" })).toBe(false);
  });
});

describe("linha do tempo das reservas", () => {
  const dia = new Date("2030-01-01T03:00:00Z"); // meia-noite em São Paulo
  const turnos = [{ starts_at: "09:00:00", ends_at: "18:00:00", is_active: true }];

  it("corta no dia a reserva que atravessa a meia-noite", () => {
    const noturna = { starts_at: "2029-12-31T21:30:00Z", ends_at: "2030-01-01T09:00:00Z" };
    expect(getMinutesInDay(noturna, dia)).toEqual({ from: 0, to: 360 });
  });

  it("ignora o que termina exatamente quando o dia começa", () => {
    expect(getMinutesInDay({ starts_at: "2029-12-31T21:30:00Z", ends_at: "2030-01-01T03:00:00Z" }, dia)).toBeNull();
  });

  it("usa os turnos e alarga em horas cheias para caber as reservas do dia", () => {
    expect(getDayTimelineRange(turnos, [], dia)).toEqual({ from: 540, to: 1080 });
    const reservas = [
      { starts_at: "2030-01-01T10:30:00Z", ends_at: "2030-01-01T12:00:00Z" },
      { starts_at: "2030-01-01T23:00:00Z", ends_at: "2030-01-02T08:00:00Z" },
    ];
    expect(getDayTimelineRange(turnos, reservas, dia)).toEqual({ from: 420, to: 1440 });
  });

  it("pede finalizacao somente do que esta em andamento e ja passou do horario", () => {
    const depois = new Date("2030-01-01T11:00:00Z");
    const antes = new Date("2030-01-01T10:59:00Z");
    expect(isAwaitingCompletion(booking("in_progress"), depois)).toBe(true);
    expect(isAwaitingCompletion(booking("in_progress"), antes)).toBe(false);
    expect(isAwaitingCompletion(booking("approved"), depois)).toBe(false);
    expect(isAwaitingCompletion(booking("completed"), depois)).toBe(false);
  });
});

describe("presenca do dia", () => {
  const turno = (starts_at: string, ends_at: string, work_mode: "onsite" | "remote" | "aula" = "onsite") => ({ starts_at, ends_at, work_mode });

  it("junta turnos contiguos do mesmo modo", () => {
    expect(mergePresence([
      turno("13:30:00", "15:30:00"),
      turno("10:00:00", "12:00:00"),
      turno("15:30:00", "17:30:00"),
      turno("19:00:00", "21:00:00"),
    ])).toEqual([turno("10:00:00", "12:00:00"), turno("13:30:00", "17:30:00"), turno("19:00:00", "21:00:00")]);
  });

  it("separa modos diferentes", () => {
    const turnos = [turno("08:00:00", "10:00:00", "aula"), turno("10:00:00", "12:00:00")];
    expect(mergePresence(turnos)).toEqual(turnos);
  });

  it("usa o dia da semana do fuso do laboratorio", () => {
    // 01h de quarta em UTC ainda é terça em São Paulo.
    expect(getDiaSemanaNoFuso(new Date("2030-01-02T01:00:00Z"), "America/Sao_Paulo")).toBe(2);
  });
});

describe("historico por equipamento", () => {
  it("agrupa por equipamento e dia, com o dia mais recente primeiro", () => {
    const reserva = (id: string, equipment_id: string, starts_at: string) =>
      booking("completed", { id, equipment_id, starts_at, equipment: { name: equipment_id } as EquipmentBooking["equipment"] });
    const grupos = groupBookingsByEquipmentAndDay([
      reserva("c", "e1", "2030-01-02T15:00:00Z"),
      reserva("b", "e1", "2030-01-02T12:00:00Z"),
      reserva("a", "e1", "2030-01-02T01:00:00Z"),
      reserva("d", "e2", "2030-01-01T12:00:00Z"),
    ], "America/Sao_Paulo");

    expect(grupos.map((grupo) => grupo.equipmentId)).toEqual(["e1", "e2"]);
    expect(grupos[0].days.map((dia) => [dia.date, dia.bookings.map((item) => item.id)])).toEqual([
      ["2030-01-02", ["b", "c"]],
      ["2030-01-01", ["a"]],
    ]);
  });
});

describe("reservar agora e equipamento ocupado", () => {
  const dia = new Date("2030-01-01T03:00:00Z"); // meia-noite em São Paulo

  it.each([
    ["2030-01-01T14:35:20Z", "2030-01-01T14:40:00.000Z"],
    ["2030-01-01T14:39:30Z", "2030-01-01T14:45:00.000Z"],
    ["2030-01-01T14:34:00Z", "2030-01-01T14:35:00.000Z"],
  ])("as %s comeca em %s", (agora, inicio) => {
    expect(getInicioAgora(new Date(agora)).toISOString()).toBe(inicio);
  });

  it("ocupa do fim marcado ate o meio-periodo em curso", () => {
    const reserva = booking("in_progress", { ends_at: "2030-01-01T11:00:00Z" });
    expect(getAwaitingSpan(reserva, dia, new Date("2030-01-01T14:35:00Z"))).toEqual({ from: 480, to: 720 });
  });

  it("ocupa desde a meia-noite o que terminou em dias anteriores", () => {
    const reserva = booking("in_progress", { ends_at: "2029-12-31T20:00:00Z" });
    expect(getAwaitingSpan(reserva, dia, new Date("2030-01-01T14:00:00Z"))).toEqual({ from: 0, to: 690 });
  });

  it("so ocupa o dia de hoje e enquanto falta finalizar", () => {
    const agora = new Date("2030-01-02T14:00:00Z");
    expect(getAwaitingSpan(booking("in_progress"), dia, agora)).toBeNull();
    expect(getAwaitingSpan(booking("completed"), dia, new Date("2030-01-01T14:00:00Z"))).toBeNull();
  });
});

describe("aprovação de reservas", () => {
  const pesquisador = { role: "researcher" as const, requires_booking_approval: false };
  const iniciante = { role: "researcher" as const, requires_booking_approval: true };
  const coordenacao = { role: "coordinator" as const, requires_booking_approval: true };

  it("fora das impressoras, só acima de 24h", () => {
    expect(reservaExigeAprovacao(iniciante, false, 24 * 60)).toBe(false);
    expect(reservaExigeAprovacao(pesquisador, false, 24 * 60 + 30)).toBe(true);
  });

  it("nas impressoras, segue o botão por pessoa", () => {
    expect(reservaExigeAprovacao(pesquisador, true, 48 * 60)).toBe(false);
    expect(reservaExigeAprovacao(iniciante, true, 30)).toBe(true);
  });

  it("a coordenação nunca espera aprovação", () => {
    expect(reservaExigeAprovacao(coordenacao, false, 72 * 60)).toBe(false);
  });
});

describe("comFimReal", () => {
  const base = { starts_at: "2030-01-01T14:55:00Z", ends_at: "2030-01-01T16:55:00Z", updated_at: "2030-01-01T14:57:00Z", released_at: null };
  it("encurta a reserva concluída antes da hora até o momento em que terminou", () => {
    expect(comFimReal({ ...base, status: "completed" as const }).ends_at).toBe("2030-01-01T14:57:00.000Z");
  });
  it("mantém o horário planejado nas demais reservas", () => {
    expect(comFimReal({ ...base, status: "approved" as const }).ends_at).toBe(base.ends_at);
  });
});

describe("getPeriodoProgramadoEReal", () => {
  it("mostra o programado e o tempo usado de uma reserva cancelada depois de começar", () => {
    const r = getPeriodoProgramadoEReal({
      status: "cancelled", starts_at: "2030-01-01T14:55:00Z", ends_at: "2030-01-01T14:57:00Z", updated_at: "2030-01-01T14:57:00Z",
      released_at: null, cancelled_at: "2030-01-01T14:57:00Z", estimated_duration_minutes: 120,
    });
    expect(r?.programado.ends_at).toBe("2030-01-01T16:55:00.000Z");
    expect(r?.minutosReais).toBe(2);
  });
  it("devolve null quando durou o previsto", () => {
    expect(getPeriodoProgramadoEReal({
      status: "completed", starts_at: "2030-01-01T14:55:00Z", ends_at: "2030-01-01T16:55:00Z", updated_at: "2030-01-01T16:55:00Z",
      released_at: null, cancelled_at: null, estimated_duration_minutes: 120,
    })).toBeNull();
  });
});

describe("getTituloReserva", () => {
  it("usa o título da impressão e cai no nome do projeto", () => {
    expect(getTituloReserva({ print_title: " Suporte do sensor ", project_name: "Projeto Demo" })).toBe("Suporte do sensor");
    expect(getTituloReserva({ print_title: null, project_name: "Projeto Demo" })).toBe("Projeto Demo");
  });
});
