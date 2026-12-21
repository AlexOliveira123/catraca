import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import type pg from "pg";
import { cancelEvent } from "../src/cancellation/service.js";
import { createPool, withTransaction } from "../src/db.js";
import { lockEvent } from "../src/events/service.js";
import { createSimulatedGateway } from "../src/gateway/simulated.js";
import { deliverDueResponses } from "../src/gateway/worker.js";
import { purchaseTicket, settleTicket } from "../src/ticketing/service.js";
import {
  APPROVED,
  Browser,
  createEventAs,
  createTestContext,
  DECLINED,
  ORGANIZER_A,
  type TestContext,
} from "./support.js";

const ROUNDS = 24;
const BURST = 16;

/** Um deadlock, se houver, vira exceção em qualquer das operações e derruba o teste. */
describe("cancelamento sob concorrência (CX-F03-F05)", () => {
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
    // O DROP com FORCE pode alcançar uma conexão que ainda está se despedindo.
    otherPool.removeAllListeners("error").on("error", () => {});
    await otherPool.end();
    await ctx.close();
  });

  const buy = (eventId: string, i = 0) =>
    purchaseTicket(i % 2 === 0 ? ctx.pool : otherPool, gateway, {
      eventId,
      cardNumber: i % 4 === 3 ? DECLINED : APPROVED,
      buyer: { channel: "partner", email: `carga${i}@example.com` },
    });
  const burst = (eventId: string, from = 0, to = BURST) =>
    Promise.all(Array.from({ length: to - from }, (_, i) => buy(eventId, from + i)));
  const tickets = async (eventId: string): Promise<Array<{ id: string; status: string }>> =>
    (
      await ctx.pool.query("SELECT id, status FROM tickets WHERE event_id = $1 ORDER BY id", [
        eventId,
      ])
    ).rows;

  /** Espera até `count` conexões deste banco estarem paradas em uma trava. */
  const waitForBlocked = async (count: number) => {
    for (let attempt = 0; attempt < 500; attempt++) {
      const { rows } = await ctx.pool.query(
        `SELECT count(*)::int AS n FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      if (rows[0].n >= count) return;
      await sleep(10);
    }
    assert.fail(`nunca houve ${count} conexões esperando trava`);
  };

  it(`compra, gateway e cancelamento juntos em ${ROUNDS} eventos não deixam ingresso ativo`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const eventId = await createEventAs(organizer, { capacity: "100" });
      await burst(eventId); // respostas já vencidas, disputadas com o cancelamento

      let racing = true;
      const deliver = async (pool: pg.Pool) => {
        while (racing) {
          await deliverDueResponses(pool);
          await sleep(1);
        }
      };
      const deliveries = Promise.all([deliver(ctx.pool), deliver(otherPool)]);
      // O cancelamento entra na fila da trava em um ponto diferente a cada rodada.
      const position = round % BURST;
      const work = Promise.all([
        burst(eventId, 0, position),
        cancelEvent(ctx.pool, eventId),
        cancelEvent(otherPool, eventId),
        burst(eventId, position, BURST),
      ]).finally(() => {
        racing = false;
      });
      const [[early, first, second, late]] = await Promise.all([work, deliveries]);
      const purchases = [...early, ...late];

      assert.deepEqual([first.ok, second.ok].sort(), [false, true], `rodada ${round}`);
      for (const result of purchases) {
        assert.ok(result.ok || result.reason === "event_not_available", `rodada ${round}`);
      }
      const settled = await tickets(eventId);
      assert.equal(settled.length, BURST + purchases.filter((result) => result.ok).length);
      const active = settled.filter(({ status }) => status === "pending" || status === "confirmed");
      assert.deepEqual(active, [], `rodada ${round}`);

      await deliverDueResponses(otherPool);
      assert.deepEqual(await tickets(eventId), settled, "resposta atrasada não muda status");
      assert.deepEqual(await buy(eventId), { ok: false, reason: "event_not_available" });
    }
  });

  it("aprovação gravada durante o cancelamento termina em estorno", async () => {
    const eventId = await createEventAs(organizer);
    const purchase = await buy(eventId);
    assert.ok(purchase.ok);
    let cancellation: ReturnType<typeof cancelEvent> | undefined;
    await withTransaction(otherPool, async (client) => {
      await settleTicket(client, purchase.ticket.id, "approved");
      cancellation = cancelEvent(ctx.pool, eventId);
      await waitForBlocked(1);
    });
    assert.deepEqual(await cancellation, { ok: true });
    assert.deepEqual(await tickets(eventId), [{ id: purchase.ticket.id, status: "refunded" }]);
  });

  it("compra na fila atrás do cancelamento encontra o evento cancelado", async () => {
    const eventId = await createEventAs(organizer);
    let queued: Promise<unknown[]> | undefined;
    await withTransaction(otherPool, async (client) => {
      await lockEvent(client, eventId);
      const cancellation = cancelEvent(ctx.pool, eventId);
      await waitForBlocked(1);
      queued = Promise.all([cancellation, buy(eventId, 1)]);
      await waitForBlocked(2);
    });
    assert.deepEqual(await queued, [{ ok: true }, { ok: false, reason: "event_not_available" }]);
    assert.deepEqual(await tickets(eventId), []);
  });
});
