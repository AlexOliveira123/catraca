import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type pg from "pg";
import { createPool } from "../src/db.js";
import { updateEvent } from "../src/events/service.js";
import { createSimulatedGateway } from "../src/gateway/simulated.js";
import { deliverDueResponses, startGatewayWorker } from "../src/gateway/worker.js";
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

const ROUNDS = 15;

describe("lotação sob compras simultâneas (R07, AC-F03-5)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  /** Segundo pool: equivale a um segundo processo, sem memória em comum. */
  let otherPool: pg.Pool;
  const gateway = createSimulatedGateway(0);

  before(async () => {
    ctx = await createTestContext();
    otherPool = createPool(ctx.databaseUrl);
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
  });
  after(async () => {
    await otherPool.end();
    await ctx.close();
  });

  const burst = (eventId: string, size: number, cardNumber = APPROVED) =>
    Promise.all(
      Array.from({ length: size }, (_, i) =>
        purchaseTicket(i % 2 === 0 ? ctx.pool : otherPool, gateway, {
          eventId,
          cardNumber,
          buyer: { channel: "partner", email: `carga${i}@example.com` },
        }),
      ),
    );
  const occupied = async (eventId: string) =>
    (
      await ctx.pool.query(
        "SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')",
        [eventId],
      )
    ).rows[0].n;

  it(`30 compras em lotação 5: 5 aceitas e 25 recusadas, em ${ROUNDS} eventos`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const eventId = await createEventAs(organizer, { capacity: "5" });
      const results = await burst(eventId, 30);
      assert.equal(results.filter((result) => result.ok).length, 5, `rodada ${round}`);
      assert.equal(
        results.filter((result) => !result.ok && result.reason === "sold_out").length,
        25,
        `rodada ${round}`,
      );
      assert.equal(await occupied(eventId), 5);
    }
  });

  it("compras, recusas e redução de lotação juntas nunca passam da lotação", async () => {
    const stopWorker = startGatewayWorker(otherPool);
    try {
      for (let round = 0; round < ROUNDS; round++) {
        const eventId = await createEventAs(organizer, { capacity: "8" });
        const input = {
          name: "Misto",
          venue: "Bar",
          startsAt: new Date(Date.now() + 86_400_000),
          capacity: 4,
          priceCents: 100,
        };
        await Promise.all([
          burst(eventId, 10, DECLINED),
          burst(eventId, 10),
          updateEvent(ctx.pool, eventId, input),
          deliverDueResponses(ctx.pool),
        ]);
        const { rows } = await ctx.pool.query("SELECT capacity FROM events WHERE id = $1", [
          eventId,
        ]);
        const count = await occupied(eventId);
        assert.ok(count <= rows[0].capacity, `${count} ocupadas em lotação ${rows[0].capacity}`);
      }
    } finally {
      await stopWorker();
    }
  });

  it("resposta pendente é entregue por outro processo depois de um reinício (AC-F03-7)", async () => {
    const eventId = await createEventAs(organizer);
    const [result] = await burst(eventId, 1);
    assert.ok(result?.ok);
    // Nada do processo que vendeu é usado daqui em diante: só o banco.
    await deliverDueResponses(otherPool);
    const { rows } = await otherPool.query("SELECT status FROM tickets WHERE id = $1", [
      result.ticket.id,
    ]);
    assert.equal(rows[0].status, "confirmed");
  });

  it("dois workers não entregam a mesma resposta duas vezes", async () => {
    const eventId = await createEventAs(organizer, { capacity: "20" });
    await deliverDueResponses(ctx.pool);
    await burst(eventId, 20);
    const delivered = await Promise.all([
      deliverDueResponses(ctx.pool),
      deliverDueResponses(otherPool),
    ]);
    assert.equal(delivered[0] + delivered[1], 20);
  });
});
