import { FormEvent, useState } from "react";

import { useT } from "../../i18n";
import { getMensagemErroReserva, getOpcoesDeExtensao, type EquipmentBooking, type MaintenanceBlock } from "../../lib/domain";
import { extendBooking } from "../../lib/supabaseRepository";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

type Props = {
  booking: EquipmentBooking;
  bookings: EquipmentBooking[];
  maintenance: MaintenanceBlock[];
  equipmentName: string;
  formatDateTime: (value: string) => string;
  onDone: () => void | Promise<void>;
  onClose: () => void;
};

export function ExtendBookingModal({ booking, bookings, equipmentName, formatDateTime, maintenance, onClose, onDone }: Props) {
  const t = useT();
  const { opcoes, proximo } = getOpcoesDeExtensao(booking, bookings, maintenance, new Date());
  const [escolha, setEscolha] = useState(opcoes.find((opcao) => opcao.allowed)?.extraMinutes ?? null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const algumaLivre = opcoes.some((opcao) => opcao.allowed);

  async function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (escolha === null) return;
    try {
      setSalvando(true);
      setErro("");
      await extendBooking(booking.id, escolha);
      await onDone();
    } catch (error) {
      setErro(getMensagemErroReserva(error));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal title={t("extend.title", { equipment: equipmentName })} description={booking.project_name} onClose={onClose}>
      <form className="grid gap-4" onSubmit={salvar}>
        {algumaLivre ? (
          <fieldset className="grid gap-2">
            <legend className="sr-only">{t("extend.action")}</legend>
            {opcoes.map((opcao) => (
              <label
                key={opcao.extraMinutes}
                className={[
                  "flex min-h-11 items-center gap-2 rounded-lg border px-3 text-base font-semibold text-text transition",
                  opcao.allowed ? "cursor-pointer hover:border-primary" : "opacity-50",
                  escolha === opcao.extraMinutes ? "border-primary bg-primary-soft" : "border-border bg-surface",
                ].join(" ")}
              >
                <input
                  checked={escolha === opcao.extraMinutes}
                  className="h-4 w-4 accent-primary"
                  disabled={!opcao.allowed}
                  name="extensao"
                  type="radio"
                  onChange={() => setEscolha(opcao.extraMinutes)}
                />
                {t("extend.option", { time: formatDateTime(opcao.endsAt) })}
              </label>
            ))}
          </fieldset>
        ) : (
          <p className="text-base text-text">{t("extend.none")}</p>
        )}
        {proximo && opcoes.some((opcao) => !opcao.allowed) ? (
          <p className="text-sm text-muted">{t("extend.blocked", { time: formatDateTime(proximo.starts_at) })}</p>
        ) : null}
        {erro ? <p className="rounded-lg border border-danger bg-danger-soft p-3 text-base font-semibold text-danger">{erro}</p> : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          {algumaLivre ? (
            <Button type="submit" disabled={salvando || escolha === null}>
              {salvando ? t("common.saving") : t("extend.confirm")}
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
