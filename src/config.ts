export interface Config {
  port: number;
  databaseUrl: string;
  partnerApiKey: string;
  /** Multiplica os atrasos do gateway simulado. 1 é o modo padrão do brief. */
  gatewayDelayScale: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const gatewayDelayScale = Number(env.GATEWAY_DELAY_SCALE ?? "1");
  if (!Number.isFinite(gatewayDelayScale) || gatewayDelayScale < 0) {
    throw new Error("GATEWAY_DELAY_SCALE precisa ser um número maior ou igual a zero");
  }
  return {
    port: Number(env.PORT ?? "3000"),
    databaseUrl: required(env, "DATABASE_URL"),
    partnerApiKey: required(env, "PARTNER_API_KEY"),
    gatewayDelayScale,
  };
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Variável de ambiente ausente: ${name}`);
  return value;
}
