import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { formatDate } from "../format.js";
import { html } from "../http/html.js";
import { errorList, sendPage } from "../http/layout.js";
import { type EventForm, parseEventForm, readEventForm, STATUS_LABEL } from "./event.js";
import { eventFields, loadOwnedEvent, sendManagementPage } from "./management.js";
import {
  createEvent,
  listEventsOnSale,
  listOrganizerEvents,
  publishEvent,
  updateEvent,
} from "./service.js";
import { eventFacts } from "./storefront.js";

export function storefrontRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/", async (request, reply) => {
    const events = await listEventsOnSale(pool);
    const list = events.map(
      (event) => html`<article class="card">
        <h2><a href="/eventos/${event.id}">${event.name}</a></h2>
        ${eventFacts(event)}
      </article>`,
    );
    return sendPage(
      request,
      reply,
      "Eventos",
      html`<h1>Eventos</h1>${events.length > 0 ? list : html`<p>Nenhum evento à venda no momento.</p>`}`,
    );
  });
}

/** Registrar dentro do escopo /organizador, que já aplica a guarda de papel. */
export function organizerEventRoutes(app: FastifyInstance, pool: Pool): void {
  app.get("/", async (request, reply) => {
    const events = await listOrganizerEvents(pool, request.user?.id ?? "");
    return sendPage(
      request,
      reply,
      "Meus eventos",
      html`<h1>Meus eventos</h1>
        <p><a href="/organizador/eventos/novo">Criar evento</a></p>
        ${
          events.length > 0
            ? html`<table>
                <thead><tr><th>Evento</th><th>Início</th><th>Status</th></tr></thead>
                <tbody>${events.map(
                  (event) => html`<tr>
                    <td><a href="/organizador/eventos/${event.id}">${event.name}</a></td>
                    <td>${formatDate(event.startsAt)}</td>
                    <td>${STATUS_LABEL[event.status]}</td>
                  </tr>`,
                )}</tbody>
              </table>`
            : html`<p>Você ainda não criou eventos.</p>`
        }`,
    );
  });

  const newEventPage = (form: Partial<EventForm>, errors: string[] = []) =>
    html`<h1>Criar evento</h1>
      ${errorList(errors)}
      <section><form method="post" action="/organizador/eventos/novo">
        ${eventFields(form)}
        <button>Criar rascunho</button>
      </form></section>`;

  app.get("/eventos/novo", async (request, reply) =>
    sendPage(request, reply, "Criar evento", newEventPage({})),
  );

  app.post("/eventos/novo", async (request, reply) => {
    const parsed = parseEventForm(readEventForm(request.body), new Date());
    if (!parsed.ok) {
      const body = newEventPage(parsed.form, parsed.errors);
      return sendPage(request, reply, "Criar evento", body, 422);
    }
    const id = await createEvent(pool, request.user?.id ?? "", parsed.input);
    return reply.redirect(`/organizador/eventos/${id}`, 303);
  });

  app.get("/eventos/:id", async (request, reply) => {
    const event = await loadOwnedEvent(pool, request, reply);
    if (!event) return reply;
    return sendManagementPage(request, reply, { pool, event });
  });

  app.post("/eventos/:id", async (request, reply) => {
    const event = await loadOwnedEvent(pool, request, reply);
    if (!event) return reply;
    const form = readEventForm(request.body);
    const parsed = parseEventForm(form, new Date());
    if (!parsed.ok) {
      const context = { pool, event, form, errors: parsed.errors };
      return sendManagementPage(request, reply, context, event.status === "cancelled" ? 409 : 422);
    }
    const result = await updateEvent(pool, event.id, parsed.input);
    if (result.ok) return reply.redirect(`/organizador/eventos/${event.id}`, 303);
    const current = (await loadOwnedEvent(pool, request, reply)) ?? event;
    const error =
      result.reason === "cancelled"
        ? "Evento cancelado não pode ser editado."
        : `A lotação não pode ser menor que as vagas ocupadas (${result.occupied}).`;
    return sendManagementPage(request, reply, { pool, event: current, form, errors: [error] }, 409);
  });

  app.post("/eventos/:id/publicar", async (request, reply) => {
    const event = await loadOwnedEvent(pool, request, reply);
    if (!event) return reply;
    if (await publishEvent(pool, event.id)) {
      return reply.redirect(`/organizador/eventos/${event.id}`, 303);
    }
    const errors = ["Só rascunho pode ser publicado."];
    return sendManagementPage(request, reply, { pool, event, errors }, 409);
  });
}
