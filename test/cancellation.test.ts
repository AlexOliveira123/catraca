import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { cancelEvent } from "../src/cancellation/service.js";
import { createSimulatedGateway } from "../src/gateway/simulated.js";
import { deliverDueResponses } from "../src/gateway/worker.js";
import { purchaseTicket } from "../src/ticketing/service.js";
import {
  APPROVED,
  Browser,
  createEventAs,
  createTestContext,
  DECLINED,
  EVENT_FORM,
  ORGANIZER_A,
  ORGANIZER_B,
  PARTICIPANT,
  type TestContext,
} from "./support.js";

describe("cancelamento: transições (F05)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  const gateway = createSimulatedGateway(0);
  before(async () => {
    ctx = await createTestContext();
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
  });
  after(() => ctx.close());

  const buy = async (eventId: string, cardNumber = APPROVED) => {
    const buyer = { channel: "partner", email: "ana@example.com" } as const;
    const result = await purchaseTicket(ctx.pool, gateway, { eventId, buyer, cardNumber });
    assert.ok(result.ok);
    return result.ticket.id;
  };
  const ticket = async (id: string) =>
    (await ctx.pool.query("SELECT status, checked_in_at FROM tickets WHERE id = $1", [id])).rows[0];
  const eventStatus = async (id: string) =>
    (await ctx.pool.query("SELECT status FROM events WHERE id = $1", [id])).rows[0].status;

  it("estorna confirmado, cancela pendente e não toca em recusado (AC-F05-3)", async () => {
    const id = await createEventAs(organizer, { capacity: "5" });
    const other = await createEventAs(organizer);
    const [entered, confirmed, declined] = [await buy(id), await buy(id), await buy(id, DECLINED)];
    const elsewhere = await buy(other);
    await deliverDueResponses(ctx.pool);
    await ctx.pool.query("UPDATE tickets SET checked_in_at = now() WHERE id = $1", [entered]);
    const pending = await buy(id);

    assert.deepEqual(await cancelEvent(ctx.pool, id), { ok: true });
    const check = async () => {
      assert.equal(await eventStatus(id), "cancelled");
      assert.equal((await ticket(entered)).status, "refunded");
      assert.ok((await ticket(entered)).checked_in_at, "o check-in fica como histórico");
      assert.equal((await ticket(confirmed)).status, "refunded");
      assert.equal((await ticket(declined)).status, "declined");
      assert.equal((await ticket(pending)).status, "cancelled");
    };
    await check();
    assert.equal((await ticket(elsewhere)).status, "confirmed");
    assert.equal(await eventStatus(other), "published");

    // A resposta atrasada é entregue, sem efeito (CX-F03-F05).
    assert.equal(await deliverDueResponses(ctx.pool), 1);
    await check();
  });

  it("recusa rascunho, já cancelado e inexistente (AC-F05-1)", async () => {
    const refused = { ok: false, reason: "not_published" };
    const draft = await createEventAs(organizer, {}, false);
    assert.deepEqual(await cancelEvent(ctx.pool, draft), refused);
    assert.equal(await eventStatus(draft), "draft");

    const id = await createEventAs(organizer);
    await cancelEvent(ctx.pool, id);
    assert.deepEqual(await cancelEvent(ctx.pool, id), refused);
    assert.equal(await eventStatus(id), "cancelled");
    assert.deepEqual(await cancelEvent(ctx.pool, "evt_nao_existe"), refused);
  });
});

describe("cancelamento: página de gestão (F05)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  let buyer: Browser;
  before(async () => {
    ctx = await createTestContext();
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
    buyer = await new Browser(ctx.app).login(PARTICIPANT);
  });
  after(() => ctx.close());

  const manage = (id: string) => `/organizador/eventos/${id}`;
  const cancel = (id: string, browser = organizer) => browser.post(`${manage(id)}/cancelar`);
  const eventStatus = async (id: string) =>
    (await ctx.pool.query("SELECT status FROM events WHERE id = $1", [id])).rows[0].status;

  it("cancela pela página, que fica sem edição, publicação e cancelamento (AC-F05-1)", async () => {
    const id = await createEventAs(organizer);
    const before = (await organizer.get(manage(id))).body;
    assert.match(before, new RegExp(`action="${manage(id)}/cancelar"`));
    assert.match(before, /<input type="checkbox"[^>]* required>/);

    const response = await cancel(id);
    assert.equal(response.statusCode, 303);
    assert.equal(response.headers.location, manage(id));
    const page = (await organizer.get(manage(id))).body;
    assert.match(page, /Status: <strong>Cancelado<\/strong>/);
    // O check-in pode continuar na página (R10); o que some é o que altera o evento.
    for (const action of ["", "/publicar", "/cancelar"]) {
      assert.ok(!page.includes(`action="${manage(id)}${action}"`), `sem ação "${action}"`);
    }
  });

  it("recusa rascunho e segundo cancelamento com 409", async () => {
    const draft = await createEventAs(organizer, {}, false);
    assert.doesNotMatch((await organizer.get(manage(draft))).body, /\/cancelar"/);
    const refused = await cancel(draft);
    assert.equal(refused.statusCode, 409);
    assert.match(refused.body, /Só evento publicado pode ser cancelado\./);
    assert.equal(await eventStatus(draft), "draft");

    const id = await createEventAs(organizer);
    await cancel(id);
    assert.equal((await cancel(id)).statusCode, 409);
    assert.equal(await eventStatus(id), "cancelled");
  });

  it("só o dono cancela", async () => {
    const id = await createEventAs(organizer, { name: "Só do A" });
    const foreign = await cancel(id, await new Browser(ctx.app).login(ORGANIZER_B));
    assert.equal(foreign.statusCode, 404);
    assert.doesNotMatch(foreign.body, /Só do A/);
    assert.equal((await cancel(id, buyer)).statusCode, 403);
    const visitor = await cancel(id, new Browser(ctx.app));
    assert.equal(visitor.statusCode, 303);
    assert.match(String(visitor.headers.location), /^\/entrar/);
    assert.equal(await eventStatus(id), "published");
  });

  it("some da vitrine e recusa edição, publicação e compra diretas (AC-F05-2, CX-F02-F05)", async () => {
    const id = await createEventAs(organizer, { name: "Fora do Ar" });
    const row = async () =>
      (await ctx.pool.query("SELECT * FROM events WHERE id = $1", [id])).rows[0];
    assert.match((await buyer.get("/")).body, /Fora do Ar/);
    await cancel(id);
    const cancelled = await row();
    assert.equal(cancelled.status, "cancelled");

    assert.doesNotMatch((await buyer.get("/")).body, /Fora do Ar/);
    assert.equal((await buyer.get(`/eventos/${id}`)).statusCode, 404);
    const edit = await organizer.post(manage(id), { ...EVENT_FORM, name: "Voltou" });
    assert.equal(edit.statusCode, 409);
    assert.match(edit.body, /Evento cancelado não pode ser editado\./);
    assert.equal((await organizer.post(manage(id), {})).statusCode, 409);
    assert.equal((await organizer.post(`${manage(id)}/publicar`)).statusCode, 409);
    const purchase = await buyer.post(`/eventos/${id}/comprar`, { cardNumber: APPROVED });
    assert.equal(purchase.statusCode, 404);

    assert.deepEqual(await row(), cancelled);
    const { rows } = await ctx.pool.query("SELECT 1 FROM tickets WHERE event_id = $1", [id]);
    assert.equal(rows.length, 0);
  });

  it("participante vê estornado e cancelado, também depois do gateway (AC-F05-3)", async () => {
    const id = await createEventAs(organizer, { name: "Dois Ingressos" });
    await buyer.post(`/eventos/${id}/comprar`, { cardNumber: APPROVED });
    await deliverDueResponses(ctx.pool);
    await buyer.post(`/eventos/${id}/comprar`, { cardNumber: APPROVED });
    await cancel(id);
    const statuses = async () =>
      [...(await buyer.get("/meus-ingressos")).body.matchAll(/<td>(\p{L}+)<\/td>\s*<td><code>/gu)]
        .map((match) => match[1])
        .sort();
    assert.deepEqual(await statuses(), ["cancelado", "estornado"]);
    await deliverDueResponses(ctx.pool);
    assert.deepEqual(await statuses(), ["cancelado", "estornado"]);
  });
});
