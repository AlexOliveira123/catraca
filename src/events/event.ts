import { parseBrl, parseInputDate } from "../format.js";
import { field, isShortText } from "../validation.js";

export type EventStatus = "draft" | "published" | "cancelled";

export const STATUS_LABEL: Record<EventStatus, string> = {
  draft: "Rascunho",
  published: "Publicado",
  cancelled: "Cancelado",
};

const MAX_CAPACITY = 1_000_000;
const MAX_PRICE_CENTS = 100_000_000;

export interface EventInput {
  name: string;
  startsAt: Date;
  venue: string;
  capacity: number;
  priceCents: number;
}

export interface Event extends EventInput {
  id: string;
  organizerId: string;
  status: EventStatus;
}

/** Texto como digitado, para devolver o formulário sem perder nada. */
export interface EventForm {
  name: string;
  startsAt: string;
  venue: string;
  capacity: string;
  price: string;
}

export type ParsedEvent =
  { ok: true; input: EventInput } | { ok: false; form: EventForm; errors: string[] };

export function readEventForm(body: unknown): EventForm {
  return {
    name: field(body, "name"),
    startsAt: field(body, "startsAt"),
    venue: field(body, "venue"),
    capacity: field(body, "capacity"),
    price: field(body, "price"),
  };
}

/** R01, na criação e na edição. */
export function parseEventForm(form: EventForm, now: Date): ParsedEvent {
  const errors: string[] = [];
  if (!isShortText(form.name)) errors.push("Informe o nome do evento.");
  if (!isShortText(form.venue)) errors.push("Informe o local.");

  const startsAt = parseInputDate(form.startsAt);
  if (!startsAt) errors.push("Informe data e hora de início válidas.");
  else if (startsAt <= now) errors.push("A data de início precisa estar no futuro.");

  const capacity = /^\d{1,9}$/.test(form.capacity) ? Number(form.capacity) : 0;
  if (capacity < 1 || capacity > MAX_CAPACITY) {
    errors.push("A lotação precisa ser um número inteiro de 1 a 1.000.000.");
  }

  const priceCents = parseBrl(form.price) ?? 0;
  if (priceCents < 1 || priceCents > MAX_PRICE_CENTS) {
    errors.push("O preço precisa ser um valor em reais maior que zero e de até R$ 1.000.000,00.");
  }

  if (errors.length > 0 || !startsAt) return { ok: false, form, errors };
  return {
    ok: true,
    input: { name: form.name, venue: form.venue, startsAt, capacity, priceCents },
  };
}
