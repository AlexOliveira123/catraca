import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getDashboard } from "../src/dashboard/service.js";
import { deliverDueResponses } from "../src/gateway/worker.js";
import {
  APPROVED,
  Browser,
  createEventAs,
  createTestContext,
  DECLINED,
  EVENT_FORM,
  ORGANIZER_A,
  PARTICIPANT,
  PARTNER_KEY,
  type TestContext,
} from "./support.js";

describe("painel e encontros da wave 4 (F07)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  let participant: Browser;
  before(async () => {
    ctx = await createTestContext();
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
    participant = await new Browser(ctx.app).login(PARTICIPANT);
  });
  after(() => ctx.close());

  const manage = (id: string) => `/organizador/eventos/${id}`;
  const settle = () => deliverDueResponses(ctx.pool);
  const api = async (url: string, payload?: object) => {
    const response = await ctx.app.inject({
      method: payload ? "POST" : "GET",
      url: `/api/partner${url}`,
      headers: { "x-api-key": PARTNER_KEY },
      ...(payload && { payload }),
    });
    return { status: response.statusCode, body: response.json() };
  };
  const buyApi = async (id: string, cardNumber = APPROVED) =>
    api(`/events/${id}/purchases`, { buyerEmail: "ana@example.com", cardNumber });
  const buyWeb = (id: string) =>
    participant.post(`/eventos/${id}/comprar`, { cardNumber: APPROVED });
  const checkin = async (id: string, code: string) => {
    const { body } = await organizer.post(`${manage(id)}/checkin`, { code });
    return /role="status">([^<]*)</.exec(body)?.[1];
  };
  /** Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados. */
  const panel = async (id: string) =>
    [
      ...(await organizer.get(manage(id))).body.matchAll(/<dt>([^<]+)<\/dt>\s*<dd>([^<]*)<\/dd>/g),
    ].map((match) => match[2]);

  it("acompanha compra, preço, recusa e os dois canais (AC-F07-1, CX-F02, F03 e F04-F07)", async () => {
    const id = await createEventAs(organizer);
    assert.deepEqual(await panel(id), ["0", "0", "0", "2", "R$ 0,00", "0"]);
    await buyApi(id);
    assert.deepEqual(await panel(id), ["0", "1", "0", "1", "R$ 0,00", "0"]);
    await buyWeb(id);
    await settle();
    assert.deepEqual(await panel(id), ["2", "0", "0", "0", "R$ 200,00", "0"]);
    await organizer.post(manage(id), { ...EVENT_FORM, capacity: "4", price: "150,00" });
    assert.deepEqual(await panel(id), ["2", "0", "0", "2", "R$ 200,00", "0"]);
    await buyApi(id);
    await buyApi(id, DECLINED);
    assert.deepEqual(await panel(id), ["2", "2", "0", "0", "R$ 200,00", "0"]);
    await settle();
    assert.deepEqual(await panel(id), ["3", "0", "0", "1", "R$ 350,00", "0"]);
  });

  it("check-in liberado soma um e só um; vale para ingresso da API (CX-F06-F07, INT-3)", async () => {
    const id = await createEventAs(organizer);
    const { body: ticket } = await buyApi(id);
    assert.equal(await checkin(id, ticket.code), "Ingresso não confirmado");
    await settle();
    assert.equal(await checkin(id, ticket.code), "Entrada liberada");
    assert.equal(await checkin(id, ticket.code), "Ingresso já utilizado");
    assert.deepEqual(await panel(id), ["1", "0", "1", "1", "R$ 100,00", "0"]);
    assert.equal((await api(`/tickets/${ticket.ticketId}`)).body.checkedIn, true);
  });

  it("cancelamento zera o painel e fecha API e check-in (AC-F07-2, CX-F05-F07, INT-1, INT-2)", async () => {
    const id = await createEventAs(organizer, { capacity: "5" });
    const entered = (await buyApi(id)).body;
    const confirmed = (await buyApi(id)).body;
    await settle();
    const pending = (await buyApi(id)).body;
    await checkin(id, entered.code);
    await organizer.post(`${manage(id)}/cancelar`, { confirm: "sim" });
    await settle(); // a resposta da compra pendente chega depois do cancelamento

    assert.deepEqual(await panel(id), ["0", "0", "0", "0", "R$ 0,00", "2"]);
    const status = async (ticketId: string) => (await api(`/tickets/${ticketId}`)).body.status;
    assert.equal(await status(entered.ticketId), "refunded");
    assert.equal(await status(confirmed.ticketId), "refunded");
    assert.equal(await status(pending.ticketId), "cancelled");

    const listed = (await api("/events")).body.map((event: { id: string }) => event.id);
    assert.ok(!listed.includes(id));
    assert.deepEqual(await buyApi(id), { status: 404, body: { error: "event_not_available" } });

    for (const ticket of [entered, confirmed, pending]) {
      assert.equal(await checkin(id, ticket.code), "Evento cancelado");
    }
    assert.equal(await checkin(id, "ZZZZZZZZ"), "Ingresso inválido para este evento");
  });

  it("números fecham entre si durante uma rajada", async () => {
    const id = await createEventAs(organizer, { capacity: "10" });
    const work = Promise.all([...Array.from({ length: 30 }, () => buyApi(id)), settle(), settle()]);
    for (let i = 0; i < 20; i++) {
      const { confirmed, pending, availableSeats, revenueCents } = await getDashboard(ctx.pool, id);
      assert.equal(confirmed + pending + availableSeats, 10);
      assert.equal(revenueCents, confirmed * 10_000);
    }
    await work;
  });

  it("id longo demais ainda recebe o erro do contrato", async () => {
    const response = await api(`/tickets/tkt_${"x".repeat(300)}`);
    assert.deepEqual(response, { status: 404, body: { error: "ticket_not_found" } });
  });
});
