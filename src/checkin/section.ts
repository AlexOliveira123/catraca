import type { ManagementSection } from "../events/management.js";
import { html } from "../http/html.js";

/** Em evento cancelado o campo continua: a lista de R10 decide a mensagem. */
export const checkinSection: ManagementSection = ({ event }) =>
  event.status === "draft"
    ? null
    : html`<section>
        <h2>Check-in</h2>
        <form method="post" action="/organizador/eventos/${event.id}/checkin">
          <label>Código do ingresso <input name="code" maxlength="50" autocomplete="off"></label>
          <button>Fazer check-in</button>
        </form>
      </section>`;
