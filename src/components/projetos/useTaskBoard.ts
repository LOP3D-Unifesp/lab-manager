import { useCallback, useEffect, useRef, useState } from "react";

import {
  getMovedColumnOrder,
  getScreenColumnOrders,
  getTaskErrorMessage,
  moveTaskToStatus,
  type PersonalOrder,
  type ProjectTask,
  type TaskPriority,
  type TaskSort,
  type TaskStatus,
} from "../../lib/projects";
import { useCurrentProfile } from "../../lib/currentUser";
import { supabase } from "../../lib/supabaseClient";
import { getTimerAfterStatusChange, toggleTaskTimer } from "../../lib/taskTimer";
import {
  archiveProjectTask,
  deleteProjectTask,
  listMyTaskOrder,
  moveProjectTask,
  saveMyTaskOrder,
  setChecklistItemDone,
  setTaskTimer,
  updateProjectTask,
} from "../../lib/supabaseRepository";
import { useTaskSort } from "./useTaskSort";

// Mudanças em rajada (mover vários cartões, salvar checklist) viram um só recarregamento.
const REFRESH_DEBOUNCE_MS = 500;

// Carrega as tarefas de um quadro e cuida de mover cards, ordenar, mudar prioridade, arquivar e apagar
// (tudo otimista, com desfazer em erro). `loader` precisa ser estável (useCallback), porque dispara um novo
// carregamento quando muda.
export function useTaskBoard(loader: () => Promise<ProjectTask[]>) {
  const { currentProfile } = useCurrentProfile();
  const [tarefas, setTarefas] = useState<ProjectTask[] | null>(null);
  const [erro, setErro] = useState("");
  const [ordem, setOrdem] = useTaskSort();
  const [ordemPessoal, setOrdemPessoal] = useState<PersonalOrder>({});
  // O quadro só aparece com a ordem da pessoa em mãos, para um arrasto não salvar por cima dela.
  const [ordemPronta, setOrdemPronta] = useState(false);
  const profileId = currentProfile?.id;

  const recarregar = useCallback(async () => {
    try {
      setTarefas(await loader());
    } catch (error) {
      setErro(getTaskErrorMessage(error));
    }
  }, [loader]);

  useEffect(() => {
    let ativo = true;
    loader()
      .then((data) => ativo && setTarefas(data))
      .catch((error) => {
        if (ativo) {
          setTarefas((current) => current ?? []);
          setErro(getTaskErrorMessage(error));
        }
      });
    return () => {
      ativo = false;
    };
  }, [loader]);

  // Quadro ao vivo: quando outra pessoa mexe nas tarefas, recarrega a lista. Durante um arrasto o recarregamento
  // espera o cartão ser solto, para ele não pular debaixo do mouse.
  const arrastandoRef = useRef(false);
  const pendenteRef = useRef(false);
  const atualizarAoVivoRef = useRef<() => void>(() => undefined);
  atualizarAoVivoRef.current = () => {
    loader()
      .then((data) => setTarefas(data))
      .catch(() => undefined);
  };

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let debounce = 0;
    const agendar = () => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        if (arrastandoRef.current) {
          pendenteRef.current = true;
          return;
        }
        atualizarAoVivoRef.current();
      }, REFRESH_DEBOUNCE_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") agendar();
    };
    document.addEventListener("visibilitychange", onVisible);
    const channel = client
      .channel(`task_board_${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_tasks" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_task_assignees" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_task_checklist_items" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_task_time_entries" }, agendar)
      .on("postgres_changes", { event: "*", schema: "public", table: "project_task_comments" }, agendar)
      .subscribe();
    return () => {
      window.clearTimeout(debounce);
      document.removeEventListener("visibilitychange", onVisible);
      void client.removeChannel(channel);
    };
  }, []);

  const arrastar = useCallback((arrastando: boolean) => {
    arrastandoRef.current = arrastando;
    if (!arrastando && pendenteRef.current) {
      pendenteRef.current = false;
      atualizarAoVivoRef.current();
    }
  }, []);

  // A ordem é relida ao voltar para a aba (a pessoa pode ter arrumado em outro aparelho). Se a leitura falhar, vale a
  // ordem comum.
  useEffect(() => {
    if (!profileId) return undefined;
    let ativo = true;
    const ler = () => {
      listMyTaskOrder(profileId)
        .then((data) => ativo && setOrdemPessoal(data))
        .catch(() => undefined)
        .finally(() => ativo && setOrdemPronta(true));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && !arrastandoRef.current) ler();
    };
    ler();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [profileId]);

  // Aplica a mudança na tela já, grava no banco e, se falhar, volta ao que estava.
  const aplicar = useCallback(
    async (mudar: (lista: ProjectTask[]) => ProjectTask[], gravar: () => Promise<void>) => {
      if (!tarefas) return;
      const anterior = tarefas;
      setTarefas(mudar(tarefas));
      try {
        setErro("");
        await gravar();
      } catch (error) {
        setTarefas(anterior);
        setErro(getTaskErrorMessage(error));
      }
    },
    [tarefas],
  );

  // `antesDe`: cartão à frente do qual a pessoa soltou a tarefa (null = fim da coluna) e que entra na ordem dela.
  // Sem ele (botões, seletor de coluna) só a coluna muda.
  const mover = useCallback(
    async (task: ProjectTask, status: TaskStatus, antesDe?: string | null) => {
      if (!tarefas || !profileId) return;
      const mudouColuna = task.status !== status;
      const coluna = antesDe === undefined ? null : getMovedColumnOrder(tarefas, ordemPessoal, task.id, status, antesDe);
      if (!mudouColuna && !coluna) return;
      const anterior = ordemPessoal;
      if (coluna) setOrdemPessoal({ ...ordemPessoal, [status]: coluna });
      await aplicar(
        (lista) => {
          const agora = new Date();
          // Mudar de coluna também liga/desliga o cronômetro (o banco faz o mesmo).
          return moveTaskToStatus(lista, task.id, status).map((item) =>
            item.id === task.id && mudouColuna ? { ...item, ...getTimerAfterStatusChange(task, status, agora) } : item,
          );
        },
        async () => {
          try {
            if (coluna) await saveMyTaskOrder(profileId, status, coluna);
            if (mudouColuna) await moveProjectTask(task.id, status);
          } catch (error) {
            setOrdemPessoal(anterior);
            throw error;
          }
        },
      );
    },
    [tarefas, ordemPessoal, profileId, aplicar],
  );

  // Escolher a ordem manual vindo de uma automática mantém os cartões como estão na tela (`visiveis`).
  const mudarOrdem = useCallback(
    async (nova: TaskSort, visiveis: ProjectTask[]) => {
      setOrdem(nova);
      if (nova !== "manual" || ordem === "manual" || !tarefas || !profileId) return;
      const colunas = getScreenColumnOrders(tarefas, visiveis, ordemPessoal, ordem);
      const anterior = ordemPessoal;
      setOrdemPessoal({ ...ordemPessoal, ...colunas });
      try {
        setErro("");
        await Promise.all(Object.entries(colunas).map(([status, ids]) => saveMyTaskOrder(profileId, status as TaskStatus, ids)));
      } catch (error) {
        setOrdemPessoal(anterior);
        setErro(getTaskErrorMessage(error));
      }
    },
    [ordem, setOrdem, tarefas, ordemPessoal, profileId],
  );

  const alternarCronometro = useCallback(
    async (task: ProjectTask, correndo: boolean) => {
      if (!currentProfile) return;
      const eu = { profile_id: currentProfile.id, full_name: currentProfile.full_name, avatar_url: currentProfile.avatar_url ?? null };
      await aplicar(
        (lista) => lista.map((item) => (item.id === task.id ? { ...item, ...toggleTaskTimer(item, correndo, new Date(), eu) } : item)),
        () => setTaskTimer(task.id, correndo),
      );
    },
    [aplicar, currentProfile],
  );

  const marcarItem = useCallback(
    async (task: ProjectTask, itemId: string, done: boolean) => {
      await aplicar(
        (lista) =>
          lista.map((item) =>
            item.id === task.id ? { ...item, checklist: item.checklist.map((entry) => (entry.id === itemId ? { ...entry, done } : entry)) } : item,
          ),
        () => setChecklistItemDone(itemId, done),
      );
    },
    [aplicar],
  );

  const mudarPrioridade = useCallback(
    async (task: ProjectTask, priority: TaskPriority) => {
      if (task.priority === priority) return;
      await aplicar(
        (lista) => lista.map((item) => (item.id === task.id ? { ...item, priority } : item)),
        () => updateProjectTask(task.id, { priority }),
      );
    },
    [aplicar],
  );

  const arquivar = useCallback(
    async (task: ProjectTask, archived: boolean) => {
      const archived_at = archived ? new Date().toISOString() : null;
      await aplicar(
        (lista) => lista.map((item) => (item.id === task.id ? { ...item, archived_at } : item)),
        () => archiveProjectTask(task.id, archived),
      );
    },
    [aplicar],
  );

  const apagar = useCallback(
    async (task: ProjectTask) => {
      await aplicar(
        (lista) => lista.filter((item) => item.id !== task.id),
        () => deleteProjectTask(task.id),
      );
    },
    [aplicar],
  );

  return {
    tarefas: ordemPronta ? tarefas : null,
    erro,
    setErro,
    recarregar,
    ordem,
    ordemPessoal,
    mudarOrdem,
    alternarCronometro,
    arrastar,
    marcarItem,
    mover,
    mudarPrioridade,
    arquivar,
    apagar,
  };
}
