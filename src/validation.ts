const EMAIL = /^[^\s@\p{Cc}]+@[^\s@.\p{Cc}]+(\.[^\s@.\p{Cc}]+)+$/u;
const CONTROL = /\p{Cc}/u;

export function isEmail(value: string): boolean {
  return value.length <= 254 && EMAIL.test(value);
}

/** Campo de texto de formulário: sempre string, sem espaços nas pontas. */
export function field(body: unknown, name: string): string {
  if (typeof body !== "object" || body === null) return "";
  const value = (body as Record<string, unknown>)[name];
  return typeof value === "string" ? value.trim() : "";
}

export function isShortText(value: string, max = 200): boolean {
  return value.length > 0 && value.length <= max && !CONTROL.test(value);
}
