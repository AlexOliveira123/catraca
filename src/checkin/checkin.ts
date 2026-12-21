import type { EventStatus } from "../events/event.js";
import { CODE_ALPHABET } from "../ids.js";
import type { Ticket } from "../ticketing/service.js";

export type CheckinOutcome =
  "invalid_ticket" | "event_cancelled" | "not_confirmed" | "already_used" | "admitted";

/** Textos fixados pelo brief (R10). */
export const CHECKIN_MESSAGE: Record<CheckinOutcome, string> = {
  invalid_ticket: "Ingresso inválido para este evento",
  event_cancelled: "Evento cancelado",
  not_confirmed: "Ingresso não confirmado",
  already_used: "Ingresso já utilizado",
  admitted: "Entrada liberada",
};

/** R10: vale a primeira situação verdadeira, então a ordem dos testes é a regra. */
export function decideCheckin({
  ticket,
  eventId,
  eventStatus,
}: {
  ticket: Pick<Ticket, "eventId" | "status" | "checkedIn"> | null;
  eventId: string;
  eventStatus: EventStatus;
}): CheckinOutcome {
  if (ticket?.eventId !== eventId) return "invalid_ticket";
  if (eventStatus === "cancelled") return "event_cancelled";
  if (ticket.status !== "confirmed") return "not_confirmed";
  if (ticket.checkedIn) return "already_used";
  return "admitted";
}

const CODE = new RegExp(`^[${CODE_ALPHABET}]+$`, "i");

/** Código como está no banco, ou null se o texto digitado não pode ser um código. */
export function normalizeCode(text: string): string | null {
  const code = text.trim();
  return CODE.test(code) ? code.toUpperCase() : null;
}
