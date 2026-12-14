"use client";

import type { CSSProperties } from "react";
import { useSubscription } from "@/lib/customer/client";
import { cn } from "@/lib/utils";

/*
 * Panel kullanıcılarının avatarı — tek kaynak. Varsayılan, adın baş harfleridir (ad ve soyadın ilk harfi) ve
 * addan türetilen sabit bir palet tonunda gösterilir; kullanıcı Hesabım'dan fotoğraf yüklerse fotoğraf gösterilir.
 * Yorum yazan müşteriler (yorumcular) ayrı PersonaAvatar çizimini kullanır.
 */

const TONES = ["violet", "ocean", "teal", "rose", "amber", "slate"] as const;

export function userInitials(name: string, fallback = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0]?.slice(0, 1) ?? fallback.trim().slice(0, 1);
  return (letters || "?").toLocaleUpperCase("tr-TR");
}

function toneFor(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
  return TONES[Math.abs(hash) % TONES.length];
}

export function UserAvatar({ name, email = "", src, className, size }: { name: string; email?: string; src?: string | null; className?: string; size?: number }) {
  const tone = toneFor((name || email).toLocaleLowerCase("tr-TR"));
  const style = {
    ...(size ? { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)) } : {}),
    "--avatar-bg": `var(--tone-${tone}-soft)`,
    "--avatar-ink": `var(--tone-${tone}-ink)`,
    "--avatar-line": `var(--tone-${tone}-line)`,
  } as CSSProperties;
  return (
    <span className={cn("persona-avatar user-avatar", className)} style={style} aria-hidden="true">
      {src ? (
        // Yüklenen fotoğraf küçük bir data URL'dir; görüntü optimizasyonu gerekmez.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" decoding="async" />
      ) : <span>{userInitials(name, email)}</span>}
    </span>
  );
}

/** Oturumdaki kullanıcı: fotoğraf sunucudaki profilden (abonelik eşitlemesi) gelir. */
export function SelfAvatar({ name, className, size }: { name: string; className?: string; size?: number }) {
  const user = useSubscription().user;
  return <UserAvatar name={name || user?.name || ""} email={user?.email} src={user?.avatar} className={className} size={size} />;
}
