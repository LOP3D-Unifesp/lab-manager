import { dictionaries, type MessageKey } from "../i18n/catalog";
import { t } from "../i18n";
import { useEffect, useMemo, useState } from "react";

import { formatScheduleTime, getFundingGrantLabels, type AvailabilitySlot, type PublicProfile, type WorkMode } from "./domain";
import { useLabClock, type LabClock } from "./labClock";
import { listAvailability, listProfiles } from "./supabaseRepository";

export type StatusPresenca = "Presente" | "Remoto" | "Em aula" | "Ausente";

export type Presenca = {
  status: StatusPresenca;
  /** Próximo turno do dia, para quem está "Ausente" agora mas ainda vem. */
  proximo: { starts_at: string; work_mode: WorkMode } | null;
};

export type Pesquisador = {
  id: string;
  nome: string;
  sobrenome: string;
  vinculo: string;
  presenca: Presenca;
  email: string;
  telefone: string;
  avatarUrl: string | null;
  bolsasFomento: string[];
  cargaHorariaSemanal: number | null;
  lattesUrl: string;
  habilidades: string[];
  marcas: Pick<PublicProfile, "role" | "is_manager" | "is_maintainer">;
};

export function getVinculoLabel(value: string | null) {
  if (!value) return t("common.notInformed");
  const key = `affiliation.${value}`;
  return key in dictionaries["pt-BR"] ? t(key as MessageKey) : value;
}

const STATUS_POR_MODO: Array<[WorkMode, StatusPresenca]> = [
  ["onsite", "Presente"],
  ["remote", "Remoto"],
  ["aula", "Em aula"],
];

// Onde a pessoa deveria estar agora, pela agenda que ela declarou (não há registro de entrada e saída). Fora do turno
// é "Ausente", com o próximo turno do dia quando houver.
export function getPresenca(profileId: string, availability: AvailabilitySlot[], clock: LabClock): Presenca {
  const deHoje = availability
    .filter((slot) => slot.profile_id === profileId && slot.weekday === clock.weekday)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const agora = deHoje.filter((slot) => slot.starts_at.slice(0, 5) <= clock.time && clock.time < slot.ends_at.slice(0, 5));

  for (const [mode, status] of STATUS_POR_MODO) {
    if (agora.some((slot) => slot.work_mode === mode)) return { status, proximo: null };
  }

  const proximo = deHoje.find((slot) => slot.starts_at.slice(0, 5) > clock.time);
  return { status: "Ausente", proximo: proximo ? { starts_at: proximo.starts_at, work_mode: proximo.work_mode } : null };
}

export function getPresencaLabel({ status, proximo }: Presenca) {
  if (!proximo) return t(`presence.${status}`);
  return t(`presence.next.${proximo.work_mode}`, { time: formatScheduleTime(proximo.starts_at) });
}

export function getPresencaVariant({ status }: Presenca) {
  const variants: Record<StatusPresenca, "success" | "info" | "warning" | "neutral"> = {
    Presente: "success",
    Remoto: "info",
    "Em aula": "warning",
    Ausente: "neutral",
  };
  return variants[status];
}

// Quem está agora primeiro (presencial, remoto, aula), depois quem ainda vem (pelo horário) e por último os ausentes.
export function comparePresenca(a: Presenca, b: Presenca) {
  const ordem = ({ status, proximo }: Presenca) => {
    if (status !== "Ausente") return String(STATUS_POR_MODO.findIndex(([, value]) => value === status));
    return proximo ? `3 ${proximo.starts_at}` : "4";
  };
  return ordem(a).localeCompare(ordem(b));
}

async function carregarDados() {
  const [profiles, availability] = await Promise.all([listProfiles(), listAvailability()]);
  return { profiles, availability };
}

function montarPesquisador(profile: PublicProfile, availability: AvailabilitySlot[], clock: LabClock): Pesquisador {
  return {
    id: profile.id,
    nome: profile.first_name,
    sobrenome: profile.last_name,
    vinculo: getVinculoLabel(profile.academic_affiliation),
    presenca: getPresenca(profile.id, availability, clock),
    email: profile.email,
    telefone: profile.phone ?? "",
    avatarUrl: profile.avatar_url,
    bolsasFomento: getFundingGrantLabels(profile),
    cargaHorariaSemanal: profile.weekly_workload_hours,
    lattesUrl: profile.lattes_url ?? "",
    habilidades: [],
    marcas: { role: profile.role, is_manager: profile.is_manager, is_maintainer: profile.is_maintainer },
  };
}

export function usePesquisadoresCadastrados() {
  const clock = useLabClock();
  const [dados, setDados] = useState<Awaited<ReturnType<typeof carregarDados>> | null>(null);

  const atualizarPesquisadores = async () => {
    setDados(await carregarDados());
  };

  useEffect(() => {
    let ativo = true;
    const carregar = () => {
      carregarDados()
        .then((carregados) => {
          if (ativo) setDados(carregados);
        })
        // Falha ao atualizar: mantém o que já estava na tela.
        .catch(() => undefined);
    };
    // Ao voltar para a aba, busca de novo: as agendas podem ter mudado enquanto a tela ficou parada.
    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregar();
    };
    carregar();
    document.addEventListener("visibilitychange", aoVoltar);

    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);

  const pesquisadores = useMemo(
    () => dados?.profiles.map((profile) => montarPesquisador(profile, dados.availability, clock)) ?? [],
    [dados, clock],
  );

  const adicionarPesquisador = async () => {
    throw new Error(t("researchers.errDirectSignup"));
  };

  const excluirPesquisador = async () => {
    throw new Error(t("researchers.errDirectDeactivate"));
  };

  return {
    pesquisadores,
    atualizarPesquisadores,
    adicionarPesquisador,
    excluirPesquisador,
  };
}
