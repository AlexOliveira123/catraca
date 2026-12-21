import { formatBrl, formatDate } from "../format.js";
import { type Html, html } from "../http/html.js";
import type { EventOnSale } from "./service.js";

export const SOLD_OUT_MESSAGE = "Ingressos esgotados";

export function eventFacts(event: EventOnSale): Html {
  return html`<p>${formatDate(event.startsAt)} · ${event.venue} · ${formatBrl(event.priceCents)}</p>
    <p>${event.availableSeats > 0 ? `Vagas disponíveis: ${event.availableSeats}` : SOLD_OUT_MESSAGE}</p>`;
}
