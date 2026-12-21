import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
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

const PURCHASE = { buyerEmail: "ana@example.com", cardNumber: APPROVED };
const JSON_TYPE = { "content-type": "application/json" };

describe("API de parceiros (F04)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  before(async () => {
    ctx = await createTestContext();
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
  });
  after(() => ctx.close());

  const call = (
    method: "GET" | "POST",
    path: string,
    payload?: string | object,
    headers: Record<string, string> = { "x-api-key": PARTNER_KEY },
  ) => ctx.app.inject({ method, url: `/api/partner${path}`, headers, ...(payload && { payload }) });

  const buy = (eventId: string, payload: string | object = PURCHASE) =>
    call("POST", `/events/${eventId}/purchases`, payload);
  const listed = async (id: string) =>
    (await call("GET", "/events")).json().find((event: { id: string }) => event.id === id);

  it("sem chave ou com chave errada, 401 antes de qualquer verificação (C-F04-1)", async () => {
    const wrongKeys: Array<Record<string, string>> = [
      {},
      { "x-api-key": "" },
      { "x-api-key": "errada" },
      { "x-api-key": `${PARTNER_KEY}x` },
      { origin: "http://outro.example" },
    ];
    const missing = "/events/evt_naoexiste/purchases";
    for (const headers of wrongKeys) {
      const responses = [
        await call("GET", "/events", undefined, headers),
        await call("GET", "/tickets/tkt_naoexiste", undefined, headers),
        await call("POST", missing, PURCHASE, headers),
        await call("POST", missing, "{quebrado", { ...headers, ...JSON_TYPE }),
        await call("POST", missing, "x", { ...headers, "content-type": "application/xml" }),
        await call("GET", "/rota-inexistente", undefined, headers),
      ];
      for (const response of responses) {
        assert.equal(response.statusCode, 401);
        assert.deepEqual(response.json(), { error: "unauthorized" });
      }
    }
  });

  it("rota desconhecida com chave válida responde 404 em JSON", async () => {
    const response = await call("GET", "/nada");
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.json(), { error: "not_found" });
    assert.equal(response.headers["cache-control"], "no-store");
  });

  it("lista só evento à venda, com os campos do contrato (C-F04-2, C-F04-3)", async () => {
    const id = await createEventAs(organizer, { price: "99,90" }, false);
    assert.equal(await listed(id), undefined);
    await organizer.post(`/organizador/eventos/${id}/publicar`);
    assert.equal((await call("GET", "/events")).statusCode, 200);
    assert.deepEqual(await listed(id), {
      id,
      name: EVENT_FORM.name,
      startsAt: `${EVENT_FORM.startsAt}:00-03:00`,
      priceCents: 9_990,
      availableSeats: 2,
    });
  });

  it("compra responde 202 pendente e ocupa vaga (C-F04-4)", async () => {
    const id = await createEventAs(organizer);
    const response = await buy(id);
    assert.equal(response.statusCode, 202);
    const { ticketId, code, ...rest } = response.json();
    assert.match(ticketId, /^tkt_/);
    assert.match(code, /^[2-9A-Z]{8}$/);
    assert.deepEqual(rest, { status: "pending" });
    assert.equal((await listed(id)).availableSeats, 1);
  });

  it("corpo inválido responde 422 sem criar ingresso (C-F04-5)", async () => {
    const id = await createEventAs(organizer);
    const send = (payload: string | undefined, type?: string) =>
      call("POST", `/events/${id}/purchases`, payload, {
        "x-api-key": PARTNER_KEY,
        ...(type && { "content-type": type }),
      });
    const { buyerEmail, cardNumber } = PURCHASE;
    const responses = [
      await buy(id, { cardNumber }),
      await buy(id, { buyerEmail }),
      await buy(id, { ...PURCHASE, buyerEmail: "x" }),
      await buy(id, { ...PURCHASE, buyerEmail: [buyerEmail] }),
      await buy(id, { ...PURCHASE, cardNumber: "123" }),
      await buy(id, { ...PURCHASE, cardNumber: "4000 0000 0000 0001" }),
      await buy(id, { ...PURCHASE, cardNumber: Number(cardNumber) }),
      await buy(id, [PURCHASE]),
      await send("{quebrado", "application/json"),
      await send("null", "application/json"),
      await send(undefined, "application/json"),
      await send(undefined),
      await send(JSON.stringify(PURCHASE), "text/plain"),
      await send(new URLSearchParams(PURCHASE).toString(), "application/x-www-form-urlencoded"),
      await buy(id, { ...PURCHASE, extra: "x".repeat(70_000) }),
    ];
    for (const [index, response] of responses.entries()) {
      assert.equal(response.statusCode, 422, `caso ${index}`);
      assert.deepEqual(response.json(), { error: "invalid_request" });
    }
    assert.equal((await listed(id)).availableSeats, 2);
  });

  it("verifica corpo, evento e vaga nesta ordem (C-F04-6, C-F04-7)", async () => {
    const draft = await createEventAs(organizer, {}, false);
    const full = await createEventAs(organizer, { capacity: "1" });
    await buy(full);
    for (const id of ["evt_naoexiste", "inv%C3%A1lido%00", draft, full]) {
      const invalid = await buy(id, { ...PURCHASE, cardNumber: "123" });
      assert.equal(invalid.statusCode, 422, id);
      assert.deepEqual(invalid.json(), { error: "invalid_request" });
      const valid = await buy(id);
      assert.equal(valid.statusCode, id === full ? 409 : 404, id);
      assert.deepEqual(valid.json(), {
        error: id === full ? "sold_out" : "event_not_available",
      });
    }
  });

  it("30 compras simultâneas em lotação 5: 5 × 202 e 25 × 409, em dois eventos (C-F04-11)", async () => {
    for (let round = 0; round < 2; round++) {
      const id = await createEventAs(organizer, { capacity: "5" });
      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          buy(id, { ...PURCHASE, buyerEmail: `carga${i}@example.com` }),
        ),
      );
      const accepted = responses.filter((response) => response.statusCode === 202);
      const refused = responses.filter((response) => response.statusCode === 409);
      assert.deepEqual([accepted.length, refused.length], [5, 25], `rodada ${round}`);
      assert.equal(new Set(accepted.map((response) => response.json().code)).size, 5);
      for (const response of refused) assert.deepEqual(response.json(), { error: "sold_out" });
      assert.equal((await listed(id)).availableSeats, 0);
    }
  });

  it("vitrine e API disputam a mesma lotação (C-F04-12)", async () => {
    const id = await createEventAs(organizer);
    const participant = await new Browser(ctx.app).login(PARTICIPANT);
    const buyOnStorefront = () =>
      participant.post(`/eventos/${id}/comprar`, { cardNumber: APPROVED });
    assert.equal((await buyOnStorefront()).statusCode, 303);
    assert.equal((await buy(id)).statusCode, 202);
    assert.equal((await buy(id)).statusCode, 409);
    const refused = await buyOnStorefront();
    assert.equal(refused.statusCode, 409);
    assert.match(refused.body, /Ingressos esgotados/);
  });

  it("consulta acompanha a resposta do gateway (C-F04-8)", async () => {
    const eventId = await createEventAs(organizer);
    const outcomes = { confirmed: APPROVED, declined: DECLINED };
    for (const [status, cardNumber] of Object.entries(outcomes)) {
      const { ticketId, code } = (await buy(eventId, { ...PURCHASE, cardNumber })).json();
      const expected = { ticketId, code, eventId, checkedIn: false };
      const pending = await call("GET", `/tickets/${ticketId}`);
      assert.equal(pending.statusCode, 200);
      assert.deepEqual(pending.json(), { ...expected, status: "pending" });
      await deliverDueResponses(ctx.pool);
      assert.deepEqual((await call("GET", `/tickets/${ticketId}`)).json(), { ...expected, status });
    }
    assert.equal((await listed(eventId)).availableSeats, 1);
  });

  it("ingresso inexistente ou com id inválido responde 404 (C-F04-9)", async () => {
    for (const id of ["tkt_naoexiste", "x", "inv%C3%A1lido%00"]) {
      const response = await call("GET", `/tickets/${id}`);
      assert.equal(response.statusCode, 404, id);
      assert.deepEqual(response.json(), { error: "ticket_not_found" });
    }
  });

  it("consulta ingresso da vitrine com o mesmo código (C-F04-10)", async () => {
    const eventId = await createEventAs(organizer);
    const participant = await new Browser(ctx.app).login(PARTICIPANT);
    await participant.post(`/eventos/${eventId}/comprar`, { cardNumber: APPROVED });
    // A vitrine não expõe o id do ingresso; só ele vem do banco.
    const { rows } = await ctx.pool.query("SELECT id FROM tickets WHERE event_id = $1", [eventId]);
    const ticket = (await call("GET", `/tickets/${rows[0].id}`)).json();
    assert.equal(ticket.eventId, eventId);
    const page = (await participant.get("/meus-ingressos")).body;
    assert.ok(page.includes(`<code>${ticket.code}</code>`));
  });
});
