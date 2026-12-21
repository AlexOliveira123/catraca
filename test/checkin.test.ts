import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHECKIN_MESSAGE, decideCheckin, normalizeCode } from "../src/checkin/checkin.js";
import type { EventStatus } from "../src/events/event.js";
import type { TicketStatus } from "../src/ticketing/service.js";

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
