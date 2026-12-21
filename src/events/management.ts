import type { FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { formatBrl, formatDate, toInputDate } from "../format.js";
import { type Html, html } from "../http/html.js";
import { errorList, sendNotFound, sendPage } from "../http/layout.js";
import { type Event, type EventForm, STATUS_LABEL } from "./event.js";
import { managementSections } from "./management-sections.js";
import { findOwnedEvent } from "./service.js";

/** O que cada seção recebe. `notice` é o retorno da ação que acabou de rodar. */
export interface ManagementContext {
  pool: Pool;
  event: Event;
  form?: EventForm;
  errors?: string[];
  notice?: string;
}

export type ManagementSection = (context: ManagementContext) => Html | null | Promise<Html | null>;

/** Guarda das rotas de gestão: devolve o evento do organizador logado ou responde 404. */
export async function loadOwnedEvent(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<Event | null> {
  const { id = "" } = request.params as { id?: string };
  const event = request.user && (await findOwnedEvent(pool, id, request.user.id));
  if (!event) {
    await sendNotFound(request, reply);
    return null;
  }
  return event;
}

export async function sendManagementPage(
  request: FastifyRequest,
  reply: FastifyReply,
  context: ManagementContext,
  status = 200,
): Promise<FastifyReply> {
  const { event } = context;
  const sections: Array<Html | null> = [];
  for (const section of managementSections) sections.push(await section(context));
  return sendPage(
    request,
    reply,
    event.name,
    html`<h1>${event.name}</h1>
      <p>Status: <strong>${STATUS_LABEL[event.status]}</strong></p>
      ${context.notice && html`<p role="status">${context.notice}</p>`}
      ${errorList(context.errors ?? [])}
      ${sections}`,
    status,
  );
}

export function eventFields(form: Partial<EventForm>): Html {
  return html`
    <label>Nome <input name="name" value="${form.name}" maxlength="200" required></label>
    <label>Data e hora de início <input name="startsAt" type="datetime-local" value="${form.startsAt}" required></label>
    <label>Local <input name="venue" value="${form.venue}" maxlength="200" required></label>
    <label>Lotação <input name="capacity" type="number" min="1" step="1" value="${form.capacity}" required></label>
    <label>Preço (R$) <input name="price" inputmode="decimal" placeholder="100,00" value="${form.price}" required></label>`;
}

export function formFromEvent(event: Event): EventForm {
  return {
    name: event.name,
    startsAt: toInputDate(event.startsAt),
    venue: event.venue,
    capacity: String(event.capacity),
    price: formatBrl(event.priceCents).replace("R$ ", ""),
  };
}

export const detailsSection: ManagementSection = ({ event, form }) => {
  if (event.status === "cancelled") {
    return html`<section>
      <h2>Dados do evento</h2>
      <p>Evento cancelado não pode ser editado nem republicado.</p>
      <ul>
        <li>Início: ${formatDate(event.startsAt)}</li>
        <li>Local: ${event.venue}</li>
        <li>Lotação: ${event.capacity}</li>
        <li>Preço: ${formatBrl(event.priceCents)}</li>
      </ul>
    </section>`;
  }
  return html`<section>
    <h2>Dados do evento</h2>
    <form method="post" action="/organizador/eventos/${event.id}">
      ${eventFields(form ?? formFromEvent(event))}
      <button>Salvar</button>
    </form>
  </section>`;
};

export const publishSection: ManagementSection = ({ event }) =>
  event.status === "draft"
    ? html`<section>
        <h2>Publicação</h2>
        <p>O evento só aparece na vitrine depois de publicado.</p>
        <form method="post" action="/organizador/eventos/${event.id}/publicar"><button>Publicar</button></form>
      </section>`
    : null;
