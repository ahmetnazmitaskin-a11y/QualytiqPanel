"use client";

import { useEffect, useSyncExternalStore } from "react";
import { customerFetch } from "@/lib/customer/client";
import { useAccountProfile } from "@/lib/use-account-profile";
import { can, withRoleOverrides, type CustomRoleDefinition, type RolePermissions } from "@/lib/team-permissions";

/*
 * Ekip ve davetler sunucudadır (/api/customer/team, lib/customer/team.ts): kullanıcılar işletmenin gerçek kayıtlarıdır.
 * Davet, 7 gün geçerli tek kullanımlık katılım bağlantısı üretir; bağlantı yalnız oluşturulduğu anda gösterilir ve
 * davet edilen kişiye paylaşılır. Bağlantıyı açan kişi o rolle işletmeye katılır ve "Aktif" olur.
 */

export type TeamRole = "Owner" | "Admin" | "Manager" | "Viewer";
export type TeamMember = { id: string; name: string; email: string; avatar?: string | null; title: string; role: TeamRole; scope: string; branches: string[] | null; status: "Aktif" | "Askıda" | "Davet bekliyor"; lastActive: string; you: boolean };
export type TeamInvitation = { userId: string; email: string; role: string; scope: string; invitedBy: string; sentAt: string; expiresAt: string; status: "Bekliyor" | "Süresi doldu" | "Kabul edildi" };

type ServerMember = { id: string; name: string; email: string; avatar?: string | null; role: string; status: TeamMember["status"]; lastActiveAt: string | null; createdAt: string; you: boolean; branches: string[] | null };
type ServerSnapshot = { members: ServerMember[]; invitations: Omit<TeamInvitation, "scope">[]; userLimit: number | null; canManage: boolean; customRoles: CustomRoleDefinition[]; rolePermissions: RolePermissions; myRole: string };
type TeamState = { loaded: boolean; members: TeamMember[]; invitations: TeamInvitation[]; userLimit: number | null; canManage: boolean; customRoles: CustomRoleDefinition[]; rolePermissions: RolePermissions; myRole: string; error: string };

const relative = (iso: string | null) => {
  if (!iso) return "—";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return minutes < 2 ? "Şimdi" : minutes < 60 ? `${minutes} dk önce` : minutes < 1440 ? `${Math.round(minutes / 60)} sa önce` : `${Math.round(minutes / 1440)} gün önce`;
};

let state: TeamState = { loaded: false, members: [], invitations: [], userLimit: null, canManage: false, customRoles: [], rolePermissions: {}, myRole: "", error: "" };
const listeners = new Set<() => void>();
const emit = (next: Partial<TeamState>) => { state = { ...state, ...next }; listeners.forEach((listener) => listener()); };
let inflight: Promise<void> | null = null;

/** Ekip verisini sunucudan yeniden okur (eylemlerden sonra ve sayfa açılışında). */
export function refreshTeam() {
  inflight ??= (async () => {
    try {
      const data = await customerFetch<ServerSnapshot>("team");
      emit({
        loaded: true, error: "", userLimit: data.userLimit, canManage: data.canManage, customRoles: data.customRoles ?? [], rolePermissions: data.rolePermissions ?? {}, myRole: data.myRole ?? "",
        members: data.members.map((member) => ({
          id: member.id, name: member.name, email: member.email, avatar: member.avatar ?? null, title: member.you ? "Siz" : member.role, role: (member.role as TeamRole), branches: member.branches,
          scope: member.branches ? member.branches.join(", ") : "Tüm şubeler", status: member.status, lastActive: member.you ? "Şimdi" : relative(member.lastActiveAt), you: member.you,
        })),
        invitations: data.invitations.map((invite) => ({ ...invite, scope: "Tüm şubeler" })),
      });
    } catch (error) {
      emit({ loaded: true, error: error instanceof Error ? error.message : "Ekip bilgisi alınamadı." });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const SERVER: TeamState = { loaded: false, members: [], invitations: [], userLimit: null, canManage: false, customRoles: [], rolePermissions: {}, myRole: "", error: "" };

export function useTeam() {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => SERVER);
  useEffect(() => { if (!state.loaded) void refreshTeam(); }, []);
  return snapshot;
}

/** Ekip üyeleri (davet bekleyenler hariç). Veri gelene kadar hesap sahibi tek üye olarak gösterilir. */
export function useTeamMembers(): TeamMember[] {
  const team = useTeam();
  const profile = useAccountProfile();
  if (!team.loaded || !team.members.length) {
    return [{ id: "self", name: profile.name || "Hesap sahibi", email: profile.email || "—", title: "Siz", role: "Owner", scope: "Tüm şubeler", branches: null, status: "Aktif", lastActive: "Şimdi", you: true }];
  }
  return team.members.filter((member) => member.status !== "Davet bekliyor");
}

export function useInvitations() {
  return useTeam().invitations;
}

export function invitationStatus(invite: TeamInvitation): TeamInvitation["status"] {
  return invite.status;
}

type ActionResult = { ok: true; path?: string } | { ok: false; reason: string };
const act = async (path: string, body: Record<string, unknown> = {}): Promise<ActionResult> => {
  try {
    const result = await customerFetch<{ ok: true; path?: string }>(path, { body });
    await refreshTeam();
    return { ok: true, path: result.path };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "İşlem tamamlanamadı." };
  }
};

/** Davet oluşturur; dönen path (/access/…) davet edilen kişiyle paylaşılacak tek kullanımlık bağlantıdır. */
export const addInvitation = (invite: { email: string; role: string; name?: string }) => act("team/invite", invite);
export const resendInvitation = (userId: string) => act(`team/${userId}/resend`);
export const revokeInvitation = (userId: string) => act(`team/${userId}/remove`);
export const changeMemberRole = (userId: string, role: string) => act(`team/${userId}/role`, { role });
export const setMemberAccess = (userId: string, active: boolean) => act(`team/${userId}/${active ? "activate" : "suspend"}`);
export const removeMember = (userId: string) => act(`team/${userId}/remove`);
export const setMemberScope = (userId: string, branches: string[] | "all") => act(`team/${userId}/scope`, { branches });

/** Davet bağlantısının tam adresi (kopyalamak için). */
export const inviteUrl = (path: string) => (typeof window === "undefined" ? path : new URL(path, window.location.origin).toString());

/* ---------------------------------------------------------------- Özel roller ve izinler
 * Ücretli paketlerde (deneme hariç) kuruma özel roller tanımlanır (Envanter §3.2). Tanımlar işletme ayarlarında (sunucu) saklanır ve
 * her istekte sunucuda uygulanır (lib/team-permissions.ts). Roller sayfası ve davet formundaki rol seçimi aynı listeyi okur. */

export type CustomRole = CustomRoleDefinition;

export function useCustomRoles(): CustomRole[] {
  return useTeam().customRoles;
}

/** Oturumdaki kullanıcının izni var mı? Ekip verisi gelene kadar iyimser değil, kapalı döner (sunucu yine denetler). */
export function useCan(permission: string) {
  const team = useTeam();
  return team.loaded && can(team.myRole, permission, withRoleOverrides(team.customRoles, team.rolePermissions));
}

/** Hazır rollerin işletmeye özel izinlerini kaydeder (yalnız Owner); boş nesne varsayılan matrise döndürür. */
export async function saveRolePermissions(permissions: RolePermissions): Promise<{ ok: true } | { ok: false; reason: string }> {
  const result = await act("team/role-permissions", { permissions });
  return result.ok ? { ok: true } : { ok: false, reason: result.reason };
}



