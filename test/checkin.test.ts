import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type pg from "pg";
import { CHECKIN_MESSAGE, decideCheckin, normalizeCode } from "../src/checkin/checkin.js";
import { checkIn } from "../src/checkin/service.js";
import { createPool } from "../src/db.js";
import type { EventStatus } from "../src/events/event.js";
import { lockEvent } from "../src/events/service.js";
import { createSimulatedGateway } from "../src/gateway/simulated.js";
import { deliverDueResponses } from "../src/gateway/worker.js";
import { purchaseTicket, type TicketStatus } from "../src/ticketing/service.js";
import {
  APPROVED,
  Browser,
  createEventAs,
  createTestContext,
  DECLINED,
  ORGANIZER_A,
  ORGANIZER_B,
  PARTICIPANT,
  type TestContext,
} from "./support.js";

const INVALID = "Ingresso inválido para este evento";
const CANCELLED = "Evento cancelado";
const NOT_CONFIRMED = "Ingresso não confirmado";
const USED = "Ingresso já utilizado";
const ADMITTED = "Entrada liberada";

describe("regra do check-in (R10, C-F06-8)", () => {
  const THIS = "evt_este";
  const OTHER = "evt_outro";
  const decide = (
    eventStatus: EventStatus,
    ticket: [eventId: string, status: TicketStatus, checkedIn: boolean] | null,
  ) => {
    const [eventId = "", status = "pending", checkedIn = false] = ticket ?? [];
    return CHECKIN_MESSAGE[
      decideCheckin({
        eventId: THIS,
        eventStatus,
        ticket: ticket && { eventId, status, checkedIn },
      })
    ];
  };

  it("devolve a primeira situação verdadeira, mesmo com várias ao mesmo tempo", () => {
    const cases: Array<[string, EventStatus, Parameters<typeof decide>[1], string]> = [
      ["inexistente", "published", null, INVALID],
      ["inexistente + cancelado", "cancelled", null, INVALID],
      ["outro evento", "published", [OTHER, "confirmed", false], INVALID],
      ["outro evento + usado", "published", [OTHER, "confirmed", true], INVALID],
      ["outro evento + não confirmado", "published", [OTHER, "pending", false], INVALID],
      ["outro + cancelado + estornado + usado", "cancelled", [OTHER, "refunded", true], INVALID],
      ["cancelado", "cancelled", [THIS, "confirmed", false], CANCELLED],
      ["cancelado + usado", "cancelled", [THIS, "confirmed", true], CANCELLED],
      ["cancelado + não confirmado", "cancelled", [THIS, "cancelled", false], CANCELLED],
      ["cancelado + recusado", "cancelled", [THIS, "declined", false], CANCELLED],
      ["cancelado + estornado + usado", "cancelled", [THIS, "refunded", true], CANCELLED],
      ["pendente", "published", [THIS, "pending", false], NOT_CONFIRMED],
      ["recusado", "published", [THIS, "declined", false], NOT_CONFIRMED],
      ["ingresso cancelado", "published", [THIS, "cancelled", false], NOT_CONFIRMED],
      ["estornado + usado", "published", [THIS, "refunded", true], NOT_CONFIRMED],
      ["usado", "published", [THIS, "confirmed", true], USED],
      ["nenhuma", "published", [THIS, "confirmed", false], ADMITTED],
    ];
    for (const [name, eventStatus, ticket, message] of cases) {
      assert.equal(decide(eventStatus, ticket), message, name);
    }
  });

  it("normaliza o código digitado e descarta o que não pode ser código", () => {
    assert.equal(normalizeCode("  k7q2m9xa\t"), "K7Q2M9XA");
    // "ſ" vira "S" em maiúscula: não pode passar por letra do alfabeto.
    for (const text of ["", "   ", "K7Q2 M9XA", "K7Q2M9X0", "K7Q2M9X\0", "K7Q2M9Xſ", "' OR 1=1"]) {
      assert.equal(normalizeCode(text), null, JSON.stringify(text));
    }
  });
});

const ROUNDS = 15;

/** Compra real; fica pendente até `deliverDueResponses`. Devolve o código. */
async function buy(ctx: TestContext, eventId: string, cardNumber = APPROVED): Promise<string> {
  const result = await purchaseTicket(ctx.pool, createSimulatedGateway(0), {
    eventId,
    cardNumber,
    buyer: { channel: "partner", email: "ana@example.com" },
  });
  assert.ok(result.ok);
  return result.ticket.code;
}

async function checkedInAt(ctx: TestContext, code: string): Promise<Date | null> {
  const { rows } = await ctx.pool.query("SELECT checked_in_at FROM tickets WHERE code = $1", [
    code,
  ]);
  return rows[0].checked_in_at;
}

describe("check-ins simultâneos (AC-F06-2, C-F06-7)", () => {
  let ctx: TestContext;
  let organizer: Browser;
  /** Segundo pool: equivale a um segundo processo, sem memória em comum. */
  let otherPool: pg.Pool;
  before(async () => {
    ctx = await createTestContext();
    otherPool = createPool(ctx.databaseUrl);
    organizer = await new Browser(ctx.app).login(ORGANIZER_A);
  });
  after(async () => {
    await otherPool.end();
    await ctx.close();
  });

  it(`20 leituras do mesmo código liberam uma entrada, em ${ROUNDS} rodadas`, async () => {
    const eventId = await createEventAs(organizer, { capacity: String(ROUNDS) });
    for (let round = 0; round < ROUNDS; round++) {
      const code = await buy(ctx, eventId);
      await deliverDueResponses(ctx.pool);
      const outcomes = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          checkIn(i % 2 === 0 ? ctx.pool : otherPool, eventId, code),
        ),
      );
      const count = (outcome: string) => outcomes.filter((other) => other === outcome).length;
      assert.equal(count("admitted"), 1, `rodada ${round}`);
      assert.equal(count("already_used"), 19, `rodada ${round}`);
      assert.ok(await checkedInAt(ctx, code));
    }
  });

  it("espera um cancelamento em andamento e não libera a entrada", async () => {
    const eventId = await createEventAs(organizer);
    const code = await buy(ctx, eventId);
    await deliverDueResponses(ctx.pool);
    const canceller = await otherPool.connect();
    try {
      await canceller.query("BEGIN");
      await lockEvent(canceller, eventId);
      const waiting = checkIn(ctx.pool, eventId, code);
      const first = await Promise.race([
        waiting,
        new Promise((resolve) => setTimeout(resolve, 200, "esperando")),
      ]);
      assert.equal(first, "esperando");
      await canceller.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [eventId]);
      await canceller.query("COMMIT");
      assert.equal(await waiting, "event_cancelled");
      assert.equal(await checkedInAt(ctx, code), null);
    } finally {
      canceller.release(true);
    }
  });
});

describe("check-in na página de gestão (F06)", () => {
  let ctx: TestContext;
  let a: Browser;
  let b: Browser;
  before(async () => {
    ctx = await createTestContext();
    a = await new Browser(ctx.app).login(ORGANIZER_A);
    b = await new Browser(ctx.app).login(ORGANIZER_B);
  });
  after(() => ctx.close());

  const post = (browser: Browser, eventId: string, code: string) =>
    browser.post(`/organizador/eventos/${eventId}/checkin`, { code });
  /** Mensagem exibida ao organizador A, exatamente como está na página. */
  const message = async (eventId: string, code: string) => {
    const response = await post(a, eventId, code);
    assert.equal(response.statusCode, 200);
    return /<p role="status">([^<]*)<\/p>/.exec(response.body)?.[1];
  };

  it("libera uma vez, com espaços e minúsculas, e depois diz que já foi usado", async () => {
    const id = await createEventAs(a);
    const code = await buy(ctx, id);
    await deliverDueResponses(ctx.pool);
    assert.equal(await message(id, ` ${code.toLowerCase()} `), ADMITTED);
    const usedAt = await checkedInAt(ctx, code);
    assert.ok(usedAt);
    assert.equal(await message(id, code), USED);
    assert.deepEqual(await checkedInAt(ctx, code), usedAt);
  });

  it("pendente só entra depois da aprovação; recusado não entra (CX-F03-F06)", async () => {
    const id = await createEventAs(a);
    const code = await buy(ctx, id);
    const declined = await buy(ctx, id, DECLINED);
    assert.equal(await message(id, code), NOT_CONFIRMED);
    await deliverDueResponses(ctx.pool);
    assert.equal(await message(id, code), ADMITTED);
    assert.equal(await message(id, declined), NOT_CONFIRMED);
    assert.equal(await checkedInAt(ctx, declined), null);
  });

  it("código inexistente, vazio, malformado ou de outro evento é inválido (CX-F02-F06)", async () => {
    const id = await createEventAs(a);
    const foreign = await buy(ctx, await createEventAs(b));
    const sibling = await buy(ctx, await createEventAs(a));
    await deliverDueResponses(ctx.pool);
    for (const code of ["ZZZZZZZZ", "", "  ", "K7Q2\0", "<b>", foreign, sibling]) {
      assert.equal(await message(id, code), INVALID, JSON.stringify(code));
    }
    assert.equal(await checkedInAt(ctx, foreign), null);
    assert.equal(await checkedInAt(ctx, sibling), null);
    const withoutBody = await a.post(`/organizador/eventos/${id}/checkin`);
    assert.ok(withoutBody.body.includes(INVALID));
  });

  it("só o dono faz check-in: 404, 403 e login, sem marcar o ingresso", async () => {
    const id = await createEventAs(a, { name: "Só do A" });
    const code = await buy(ctx, id);
    await deliverDueResponses(ctx.pool);
    const other = await post(b, id, code);
    assert.equal(other.statusCode, 404);
    assert.doesNotMatch(other.body, /Só do A|Entrada liberada/);
    const participant = await new Browser(ctx.app).login(PARTICIPANT);
    assert.equal((await post(participant, id, code)).statusCode, 403);
    const visitor = await post(new Browser(ctx.app), id, code);
    assert.equal(visitor.statusCode, 303);
    assert.match(String(visitor.headers.location), /^\/entrar/);
    assert.equal(await checkedInAt(ctx, code), null);
  });

  it("o campo existe em publicado e cancelado, não em rascunho", async () => {
    const id = await createEventAs(a, {}, false);
    const hasField = async () =>
      (await a.get(`/organizador/eventos/${id}`)).body.includes('name="code"');
    assert.equal(await hasField(), false);
    await a.post(`/organizador/eventos/${id}/publicar`);
    assert.equal(await hasField(), true);
    const code = await buy(ctx, id);
    await deliverDueResponses(ctx.pool);
    // O cancelamento é da F05; aqui basta o status do evento.
    await ctx.pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [id]);
    assert.equal(await hasField(), true);
    assert.equal(await message(id, code), CANCELLED);
    assert.equal(await message(id, "ZZZZZZZZ"), INVALID);
    assert.equal(await checkedInAt(ctx, code), null);
  });
});
