const OFFSET = "-03:00";
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** `2026-12-05T21:00:00-03:00`, o formato do contrato da API. */
export function toIsoLocal(date: Date): string {
  return new Date(date.getTime() - OFFSET_MS).toISOString().slice(0, 19) + OFFSET;
}

/** Valor de `<input type="datetime-local">`. */
export function toInputDate(date: Date): string {
  return toIsoLocal(date).slice(0, 16);
}

/** Interpreta `datetime-local` em UTC-03:00; null se o formato ou o dia não existir. */
export function parseInputDate(value: string): Date | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/.exec(value);
  if (!match?.[1]) return null;
  const date = new Date(`${match[1]}:00${OFFSET}`);
  // 30/02 viraria 02/03 em silêncio; a volta ao texto denuncia.
  if (Number.isNaN(date.getTime()) || toInputDate(date) !== match[1]) return null;
  return date;
}

export function formatDate(date: Date): string {
  const [day = "", time = ""] = toInputDate(date).split("T");
  return `${day.split("-").reverse().join("/")} às ${time}`;
}

export function formatBrl(cents: number): string {
  const reais = Math.floor(cents / 100)
    .toString()
    .replace(/\B(?=(\d{3})+$)/g, ".");
  return `R$ ${reais},${String(cents % 100).padStart(2, "0")}`;
}

/** Aceita `100`, `100,5`, `100.00` e `1.234,56`; null se não for um valor em reais. */
export function parseBrl(value: string): number | null {
  const text = value.replace(/^R\$\s*/i, "");
  const thousands = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text);
  if (!thousands && !/^\d{1,9}([.,]\d{1,2})?$/.test(text)) return null;
  const normalized = (thousands ? text.replaceAll(".", "") : text).replace(",", ".");
  const [reais = "0", cents = ""] = normalized.split(".");
  return Number(reais) * 100 + Number(cents.padEnd(2, "0"));
}
