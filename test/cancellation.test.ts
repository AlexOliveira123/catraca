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
  ORGANIZER_A,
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
