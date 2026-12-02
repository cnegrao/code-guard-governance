/** Closed JSON parsers. Values are copied and deeply frozen; errors disclose no input. */
export class HubContractError extends Error {
  constructor() { super('HUB_CONTRACT_REJECTED'); }
}
export function requireContract(condition: unknown): asserts condition {
  if (!condition) throw new HubContractError();
}
export type Schema<T> = (input: unknown) => T;
export type Parsed<S> = S extends Schema<infer T> ? T : never;
export const text: Schema<string> = value => {
  requireContract(typeof value === 'string' && value.length > 0 && value.length <= 4096 && value.trim() === value);
  return value;
};
export const version: Schema<string> = value => {
  const result = text(value);
  requireContract(!/^(latest|current|head)$/i.test(result));
  return result;
};
export const digest: Schema<string> = value => {
  requireContract(typeof value === 'string' && /^[a-f0-9]{64}$/.test(value));
  return value;
};
export const integer: Schema<number> = value => {
  requireContract(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
  return value;
};
export function literal<const T extends string | boolean | null>(expected: T): Schema<T> {
  return value => { requireContract(value === expected); return expected; };
}
export function enumeration<const T extends readonly string[]>(values: T): Schema<T[number]> {
  return value => { requireContract(typeof value === 'string' && values.includes(value)); return value as T[number]; };
}
export function nullable<T>(schema: Schema<T>): Schema<T | null> {
  return value => value === null ? null : schema(value);
}
export function array<T>(schema: Schema<T>, minimum = 0): Schema<readonly T[]> {
  return value => {
    requireContract(Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && value.length >= minimum);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    requireContract(Reflect.ownKeys(value).length === value.length + 1);
    const output: T[] = [];
    for (let i = 0; i < value.length; i++) {
      const descriptor = descriptors[String(i)];
      requireContract(descriptor && 'value' in descriptor && descriptor.enumerable);
      output.push(schema(descriptor.value));
    }
    return Object.freeze(output);
  };
}
export function object<const S extends Record<string, Schema<unknown>>>(shape: S): Schema<{ readonly [K in keyof S]: Parsed<S[K]> }> {
  return value => {
    requireContract(value !== null && typeof value === 'object' && !Array.isArray(value));
    requireContract(Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(value);
    requireContract(keys.length === Object.keys(shape).length && keys.every(k => typeof k === 'string' && Object.hasOwn(shape, k)));
    const output: Record<string, unknown> = {};
    for (const [key, schema] of Object.entries(shape)) {
      requireContract(descriptors[key] && 'value' in descriptors[key] && descriptors[key].enumerable);
      output[key] = schema(descriptors[key].value);
    }
    return Object.freeze(output) as { readonly [K in keyof S]: Parsed<S[K]> };
  };
}
export function union<const S extends readonly Schema<unknown>[]>(...schemas: S): Schema<Parsed<S[number]>> {
  return value => {
    for (const schema of schemas) {
      try { return schema(value) as Parsed<S[number]>; } catch (error) {
        if (!(error instanceof HubContractError)) throw error;
      }
    }
    throw new HubContractError();
  };
}
/** Preserve microseconds and offsets verbatim. Never round through JavaScript Date. */
export const timestamp: Schema<string> = value => {
  const result = text(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(Z|[+-](\d{2}):(\d{2}))$/.exec(result);
  requireContract(match);
  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = match;
  const y = Number(year), m = Number(month), d = Number(day);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  requireContract(y > 0 && m >= 1 && m <= 12 && d >= 1 && d <= days[m - 1] && Number(hour) < 24 && Number(minute) < 60 && Number(second) < 60);
  requireContract(!offsetHour || (Number(offsetHour) <= 14 && Number(offsetMinute) < 60 && (Number(offsetHour) < 14 || Number(offsetMinute) === 0)));
  return result;
};
export function same(left: unknown, right: unknown): boolean { return JSON.stringify(left) === JSON.stringify(right); }
export function unique<T>(values: readonly T[], key: (value: T) => string): void {
  requireContract(new Set(values.map(key)).size === values.length);
}
/** Normalize trusted-adapter failures without leaking target existence through errors. */
export function attest(check: () => boolean): void {
  try { requireContract(check() === true); } catch { throw new HubContractError(); }
}
