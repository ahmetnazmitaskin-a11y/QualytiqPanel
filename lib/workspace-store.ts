"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { readOnboardingState } from "./onboarding-store";
import { useSubscription } from "./customer/client";

/*
 * Hesabın erişebildiği işletmeler ve seçili (geçerli) işletme.
 * Başlıktaki profil menüsü ile Hesabım > İşletmelerim aynı seçimi okur ve yazar.
 * Yeni hesapta yalnız kayıt sırasında oluşturulan işletme vardır; adı kayıt akışından gelir.
 */

export type WorkspaceRole = "Owner" | "Admin" | "Manager" | "Viewer";
export type WorkspaceEntry = { id: string; name: string; role: WorkspaceRole; scope: string; members: number; branches: number };

const PRIMARY_ID = "ws-primary";
const DEFAULT_NAME = "İşletmem";

/** Varsayılan liste (sunucu ve ilk boyama); ad, istemcide kayıt bilgisinden güncellenir. */
export const DEFAULT_WORKSPACES: WorkspaceEntry[] = [
  { id: PRIMARY_ID, name: DEFAULT_NAME, role: "Owner", scope: "Tüm şubeler", members: 1, branches: 0 },
];

/** Kayıtta girilen işletme adıyla hesabın işletmeleri. */
export function useWorkspaces(): WorkspaceEntry[] {
  const { orgName } = useSubscription();
  const [onboardingName, setName] = useState(DEFAULT_NAME);
  // Sunucudaki işletme adı (ör. yönetici bağlantısıyla açılan demo hesabı) kayıt akışındaki addan önce gelir.
  const name = orgName || onboardingName;
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setName(readOnboardingState()?.business?.name?.trim() || DEFAULT_NAME));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  return name === DEFAULT_NAME ? DEFAULT_WORKSPACES : [{ ...DEFAULT_WORKSPACES[0], name }];
}

const STORAGE_KEY = "qualytiq:current-workspace:v1";
const CHANGE_EVENT = "qualytiq:current-workspace-change";

export function readCurrentWorkspaceId(): string {
  if (typeof window === "undefined") return PRIMARY_ID;
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? PRIMARY_ID;
  } catch {
    return PRIMARY_ID;
  }
}

export function writeCurrentWorkspaceId(id: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Depolama kapalıysa seçim yalnız bu oturumda olay ile yayılır.
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: id }));
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) onChange(); };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Geçerli işletme kimliği; sunucuda ve ilk boyamada varsayılan işletmedir. */
export function useCurrentWorkspaceId() {
  return useSyncExternalStore(subscribe, readCurrentWorkspaceId, () => PRIMARY_ID);
}
