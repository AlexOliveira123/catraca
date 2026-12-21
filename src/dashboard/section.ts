import type { ManagementSection } from "../events/management.js";
import { formatBrl } from "../format.js";
import { html } from "../http/html.js";
import { getDashboard } from "./service.js";

export const dashboardSection: ManagementSection = async ({ pool, event }) => {
  const numbers = await getDashboard(pool, event.id);
  const items: Array<[label: string, value: string | number]> = [
    ["Confirmados", numbers.confirmed],
    ["Pendentes", numbers.pending],
    ["Check-ins", numbers.checkedIn],
    ["Vagas disponíveis", numbers.availableSeats],
    ["Receita", formatBrl(numbers.revenueCents)],
    ["Estornados", numbers.refunded],
  ];
  return html`<section>
    <h2>Painel</h2>
    <dl class="numbers">${items.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
  </section>`;
};
