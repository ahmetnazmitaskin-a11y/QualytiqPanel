/*
 * Ekip izinleri — tek kaynak (arayüz ve sunucu). Hazır roller (Owner, Admin, Manager, Viewer) bu matristen,
 * özel roller işletme ayarlarındaki `customRoles` listesinden izin alır. Sunucu her yazma isteğinde
 * `can()` ile denetler (lib/customer/server.ts › requirePermission); arayüz aynı fonksiyonla düğmeleri kapatır.
 * İzin anahtarı "Modül · İşlem" biçimindedir (özel rol formu bu anahtarları saklar).
 */

export const BUILTIN_ROLES = ["Owner", "Admin", "Manager", "Viewer"] as const;
/** Rollerin ekrandaki Türkçe adları (anahtarlar ve sunucu kayıtları İngilizce kalır). Arayüz rol adını yalnız buradan yazar. */
export const ROLE_LABELS: Record<string, string> = { Owner: "Sahip", Admin: "Yönetici", Manager: "Müdür", Viewer: "İzleyici" };
export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;
export type BuiltinRole = (typeof BUILTIN_ROLES)[number];

type Grant = [owner: boolean, admin: boolean, manager: boolean, viewer: boolean];

export const PERMISSION_MODULES: { module: string; actions: { label: string; roles: Grant }[] }[] = [
  { module: "Yorumlar & yanıtlar", actions: [{ label: "Görüntüleme", roles: [true, true, true, true] }, { label: "Yanıt yazma", roles: [true, true, true, false] }, { label: "Yayın onayı", roles: [true, true, true, false] }] },
  { module: "AI Merkezi", actions: [{ label: "AI taslağı üretme", roles: [true, true, true, false] }, { label: "Kalite politikası", roles: [true, true, false, false] }] },
  { module: "Raporlar", actions: [{ label: "Rapor oluşturma", roles: [true, true, true, false] }, { label: "Dışa aktarma", roles: [true, true, false, false] }] },
  { module: "Yönetim", actions: [{ label: "Şirket ayarları", roles: [true, true, false, false] }, { label: "Kullanıcı yönetimi", roles: [true, true, false, false] }, { label: "Faturalandırma", roles: [true, false, false, false] }, { label: "Entegrasyonlar", roles: [true, true, false, false] }] },
];

const key = (module: string, label: string) => `${module} · ${label}`;
export const ALL_PERMISSIONS = PERMISSION_MODULES.flatMap((module) => module.actions.map((action) => key(module.module, action.label)));

/** Sunucunun denetlediği izinler. */
export const PERMISSION = {
  view: key("Yorumlar & yanıtlar", "Görüntüleme"),
  reply: key("Yorumlar & yanıtlar", "Yanıt yazma"),
  publish: key("Yorumlar & yanıtlar", "Yayın onayı"),
  aiDraft: key("AI Merkezi", "AI taslağı üretme"),
  aiPolicy: key("AI Merkezi", "Kalite politikası"),
  reports: key("Raporlar", "Rapor oluşturma"),
  export: key("Raporlar", "Dışa aktarma"),
  settings: key("Yönetim", "Şirket ayarları"),
  team: key("Yönetim", "Kullanıcı yönetimi"),
  billing: key("Yönetim", "Faturalandırma"),
  integrations: key("Yönetim", "Entegrasyonlar"),
} as const;
export type Permission = (typeof PERMISSION)[keyof typeof PERMISSION];

/** `builtin`: hazır rolün işletmeye özel izin seti (Roller & izinler › İzin matrisi); listede özel rol olarak gösterilmez. */
export type CustomRoleDefinition = { id: string; name: string; description: string; permissions: string[]; createdAt: string; builtin?: true };

/** İzinleri işletme bazında düzenlenebilen hazır roller (Owner her zaman tüm izinlere sahiptir). */
export const EDITABLE_ROLES = ["Admin", "Manager", "Viewer"] as const;
export type EditableRole = (typeof EDITABLE_ROLES)[number];
export type RolePermissions = Partial<Record<EditableRole, string[]>>;

/** Sunucuya gelen hazır rol izinlerini doğrular: yalnız bilinen roller ve izinler; görüntüleme her rolde kalır. */
export function sanitizeRolePermissions(input: unknown): RolePermissions {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: RolePermissions = {};
  for (const role of EDITABLE_ROLES) {
    const list = (input as Record<string, unknown>)[role];
    if (!Array.isArray(list)) continue;
    const valid = list.filter((permission): permission is string => typeof permission === "string" && ALL_PERMISSIONS.includes(permission));
    out[role] = Array.from(new Set([PERMISSION.view, ...valid]));
  }
  return out;
}

/** Özel rol listesine hazır rollerin işletmeye özel izin setlerini ekler; `permissionsFor` ve `can` bu kayıtları okur. */
export function withRoleOverrides(customRoles: readonly CustomRoleDefinition[], overrides: RolePermissions): CustomRoleDefinition[] {
  const extra = EDITABLE_ROLES.filter((role) => overrides[role]).map((role) => ({ id: `builtin-${role.toLowerCase()}`, name: role, description: "", permissions: overrides[role] ?? [], createdAt: "", builtin: true as const }));
  return [...customRoles.filter((role) => !role.builtin), ...extra];
}

/** Listedeki hazır rol izin setlerini geri çıkarır (arayüz matrisi için). */
export function roleOverridesOf(customRoles: readonly CustomRoleDefinition[]): RolePermissions {
  const out: RolePermissions = {};
  for (const role of customRoles) if (role.builtin && (EDITABLE_ROLES as readonly string[]).includes(role.name)) out[role.name as EditableRole] = role.permissions;
  return out;
}

/** Hazır rolün izin listesi. */
export function builtinPermissions(role: BuiltinRole) {
  const index = BUILTIN_ROLES.indexOf(role);
  return PERMISSION_MODULES.flatMap((module) => module.actions.filter((action) => action.roles[index]).map((action) => key(module.module, action.label)));
}

/** Rolün izinleri: hazır rol işletmenin izin setinden (yoksa varsayılan matristen), özel rol adına göre listeden; bilinmeyen rol yalnız görüntüler. */
export function permissionsFor(role: string, customRoles: readonly CustomRoleDefinition[] = []): string[] {
  if ((BUILTIN_ROLES as readonly string[]).includes(role)) {
    const override = role === "Owner" ? undefined : customRoles.find((item) => item.builtin && item.name === role);
    return override ? Array.from(new Set([PERMISSION.view, ...override.permissions.filter((permission) => ALL_PERMISSIONS.includes(permission))])) : builtinPermissions(role as BuiltinRole);
  }
  const custom = customRoles.find((item) => !item.builtin && item.name.toLocaleLowerCase("tr-TR") === role.toLocaleLowerCase("tr-TR"));
  return custom ? [PERMISSION.view, ...custom.permissions.filter((permission) => ALL_PERMISSIONS.includes(permission))] : [PERMISSION.view];
}

export function can(role: string | null | undefined, permission: string, customRoles: readonly CustomRoleDefinition[] = []) {
  if (!role) return false;
  if (role === "Owner") return true;
  return permissionsFor(role, customRoles).includes(permission);
}

/** Sunucuya gelen özel rol listesini doğrular (ad 2–40 karakter, hazır rol adı olamaz, en az bir geçerli izin). */
export function sanitizeCustomRoles(input: unknown): CustomRoleDefinition[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: CustomRoleDefinition[] = [];
  for (const item of input.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 40) : "";
    const lowered = name.toLocaleLowerCase("tr-TR");
    if (name.length < 2 || (BUILTIN_ROLES as readonly string[]).some((role) => role.toLocaleLowerCase("tr-TR") === lowered) || seen.has(lowered)) continue;
    const permissions = Array.isArray(raw.permissions) ? raw.permissions.filter((permission): permission is string => typeof permission === "string" && ALL_PERMISSIONS.includes(permission)) : [];
    if (!permissions.length) continue;
    seen.add(lowered);
    out.push({
      id: typeof raw.id === "string" && /^[a-z0-9-]{3,40}$/.test(raw.id) ? raw.id : `role-${out.length}-${Date.now().toString(36)}`,
      name, description: typeof raw.description === "string" ? raw.description.trim().slice(0, 120) : "",
      permissions: Array.from(new Set(permissions)), createdAt: typeof raw.createdAt === "string" ? raw.createdAt.slice(0, 40) : new Date().toISOString(),
    });
  }
  return out;
}
