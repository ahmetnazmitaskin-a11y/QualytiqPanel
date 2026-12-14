import type { AdminPermission } from "@/lib/admin/permissions";
import { audit, type AdminContext } from "./auth";
import { AdminHttpError, newId, nowIso } from "./runtime";
import { clampInt, like } from "./query-limits";

export { like };

/*
 * Yönetim API'sinin ortak girdi, sorgu ve rota yardımcıları. SQL yalnız bağlanmış parametre (?) kullanır.
 */

export type Body = Record<string, unknown>;
export type Input = { params: Record<string, string>; body: Body; query: URLSearchParams; request: Request };
export type Handler = (ctx: AdminContext, input: Input) => Promise<unknown>;
export type Route = { method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; permission: AdminPermission | null; handler: Handler };

export const bad = (message: string) => new AdminHttpError(400, message);

export function str(body: Body, key: string, { max = 200, required = false, label = key } = {}) {
  const value = body[key];
  if (value === undefined || value === null || value === "") {
    if (required) throw bad(`${label} gerekli.`);
    return undefined;
  }
  if (typeof value !== "string") throw bad(`${label} metin olmalı.`);
  const trimmed = value.trim();
  if (required && !trimmed) throw bad(`${label} gerekli.`);
  if (trimmed.length > max) throw bad(`${label} en fazla ${max} karakter olabilir.`);
  return trimmed;
}

export function int(value: unknown, label: string, min: number, max: number) {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < min || number > max) throw bad(`${label} ${min}–${max} arasında tam sayı olmalı.`);
  return number;
}

export function oneOf<T extends string>(value: unknown, list: readonly T[], label: string): T {
  if (typeof value !== "string" || !(list as readonly string[]).includes(value)) throw bad(`${label} geçersiz.`);
  return value as T;
}

export function isoDate(value: unknown, label: string, { required = false } = {}) {
  if (value === undefined || value === null || value === "") {
    if (required) throw bad(`${label} gerekli.`);
    return null;
  }
  if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) throw bad(`${label} geçersiz tarih.`);
  return new Date(value).toISOString();
}

export function paging(query: URLSearchParams, size = 25) {
  const page = clampInt(query.get("page"), 1, 1000, 1);
  const pageSize = clampInt(query.get("pageSize"), 5, 100, size);
  return { page, pageSize, offset: (page - 1) * pageSize };
}


export async function all<T>(ctx: AdminContext, sql: string, ...binds: unknown[]) {
  return (await ctx.d1.prepare(sql).bind(...binds).all<T>()).results;
}
export async function first<T>(ctx: AdminContext, sql: string, ...binds: unknown[]) {
  return ctx.d1.prepare(sql).bind(...binds).first<T>();
}
export async function run(ctx: AdminContext, sql: string, ...binds: unknown[]) {
  await ctx.d1.prepare(sql).bind(...binds).run();
}

export async function mustFind<T>(ctx: AdminContext, sql: string, id: string, label: string) {
  const row = await first<T>(ctx, sql, id);
  if (!row) throw new AdminHttpError(404, `${label} bulunamadı.`);
  return row;
}

/** Filtre koşullarını ve bağlanmış değerleri birlikte toplar. */
export function where() {
  const clauses: string[] = [];
  const binds: unknown[] = [];
  return {
    add(clause: string, ...values: unknown[]) { clauses.push(clause); binds.push(...values); },
    sql: () => (clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""),
    binds,
  };
}

export const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** Virgülle ayrılmış etiket listesini normalleştirir (küçük harf, tekil, en fazla 8). */
export function normalizeTags(value: unknown) {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const tags = Array.from(new Set(list.filter((item): item is string => typeof item === "string").map((item) => item.trim().toLocaleLowerCase("tr-TR").replace(/[^a-z0-9çğıöşü-]/g, "")).filter((item) => item.length >= 2 && item.length <= 24)));
  if (tags.length > 8) throw bad("En fazla 8 etiket eklenebilir.");
  return tags.join(",");
}

/**
 * MRR değişimini gelir hareketi olarak kaydeder (yeni, büyüme, küçülme, kayıp, geri dönüş).
 * Değişim yoksa kayıt yazılmaz.
 */
export async function recordMrrChange(ctx: AdminContext, orgId: string, before: number, after: number, note: string, forced?: "new" | "churn" | "reactivation") {
  if (before === after && !forced) return;
  const type = forced ?? (before === 0 && after > 0 ? "new" : after === 0 && before > 0 ? "churn" : after > before ? "expansion" : "contraction");
  await run(ctx, "INSERT INTO mrr_events (id, org_id, type, amount_cents, mrr_after_cents, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", newId("mrr"), orgId, type, after - before, after, note.slice(0, 200), nowIso());
}

export { audit };

/** Kullanıcı satırından kimlik sırlarını (şifre özeti/tuzu, 2FA sırrı, kurtarma kodları) çıkarır: yönetim yanıtlarına girmez. */
const SECRET_USER_COLUMNS = new Set(["password_hash", "password_salt", "totp_secret", "recovery_codes", "totp_last_step"]);
export function withoutSecrets<T extends Record<string, unknown>>(row: T): T {
  return Object.fromEntries(Object.entries(row).filter(([key]) => !SECRET_USER_COLUMNS.has(key))) as T;
}
