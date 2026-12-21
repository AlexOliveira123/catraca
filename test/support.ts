import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import pg from "pg";
import { SEED_PASSWORD, seed } from "../src/accounts/seed.js";
import { buildApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { createPool, migrate } from "../src/db.js";
import { toInputDate } from "../src/format.js";

export const ORGANIZER_A = "organizador.a@catraca.test";
export const ORGANIZER_B = "organizador.b@catraca.test";
export const PARTICIPANT = "participante@catraca.test";
export const PARTNER_KEY = "chave-de-teste";
export const APPROVED = "4000000000000001";
export const DECLINED = "4000000000000002";

export interface TestContext {
  app: FastifyInstance;
  pool: pg.Pool;
  databaseUrl: string;
  config: Config;
  close(): Promise<void>;
}

/** Banco próprio por arquivo de teste: os arquivos rodam em paralelo sem se enxergar. */
export async function createTestContext(): Promise<TestContext> {
  const adminUrl = process.env.TEST_DATABASE_URL;
  if (!adminUrl) throw new Error("Defina TEST_DATABASE_URL, ou rode ./catraca gates");
  const name = `catraca_test_${randomBytes(6).toString("hex")}`;
  await admin(adminUrl, `CREATE DATABASE ${name}`);

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const databaseUrl = url.toString();
  const pool = createTestPool(databaseUrl);
  await migrate(pool);
  await seed(pool);
  const config: Config = {
    port: 0,
    databaseUrl,
    partnerApiKey: PARTNER_KEY,
    gatewayDelayScale: 0,
  };
  const app = await buildApp({ pool, config });
  return {
    app,
    pool,
    databaseUrl,
    config,
    async close() {
      await app.close();
      await pool.end();
      await admin(adminUrl, `DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}

/** O DROP com FORCE pode alcançar conexões que ainda estão se despedindo: aqui isso não é erro. */
export function createTestPool(databaseUrl: string): pg.Pool {
  const pool = createPool(databaseUrl);
  pool.removeAllListeners("error").on("error", () => {});
  return pool;
}

async function admin(connectionString: string, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Navegador mínimo: guarda o cookie de sessão e envia formulários. */
export class Browser {
  private cookie = "";
  constructor(private readonly app: FastifyInstance) {}

  get(url: string) {
    return this.send({ method: "GET", url });
  }

  post(url: string, form: Record<string, string> = {}, headers: Record<string, string> = {}) {
    return this.send({
      method: "POST",
      url,
      payload: new URLSearchParams(form).toString(),
      headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    });
  }

  async login(email: string, password = SEED_PASSWORD): Promise<this> {
    const response = await this.post("/entrar", { email, password });
    if (response.statusCode !== 303) throw new Error(`login de ${email} falhou`);
    return this;
  }

  private async send(options: {
    method: "GET" | "POST";
    url: string;
    payload?: string;
    headers?: Record<string, string>;
  }) {
    const response = await this.app.inject({
      ...options,
      headers: { ...options.headers, cookie: this.cookie },
    });
    const session = response.cookies.find((cookie) => cookie.name === "catraca_session");
    if (session) this.cookie = session.value ? `${session.name}=${session.value}` : "";
    return response;
  }
}

/** Valor de `datetime-local` a N dias de agora, no horário de Brasília. */
export function inDays(days: number): string {
  return toInputDate(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

export const EVENT_FORM = {
  name: "Jazz no Porão",
  startsAt: inDays(30),
  venue: "Bar do Zé",
  capacity: "2",
  price: "100,00",
};

/** Cria o evento pela interface e devolve o id. */
export async function createEventAs(
  organizer: Browser,
  form: Partial<typeof EVENT_FORM> = {},
  publish = true,
): Promise<string> {
  const created = await organizer.post("/organizador/eventos/novo", { ...EVENT_FORM, ...form });
  const id = String(created.headers.location).split("/").at(-1) ?? "";
  if (created.statusCode !== 303) throw new Error(`criação falhou: ${created.statusCode}`);
  if (publish) await organizer.post(`/organizador/eventos/${id}/publicar`);
  return id;
}
