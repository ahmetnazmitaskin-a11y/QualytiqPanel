import { cn } from "@/lib/utils";
import { createPersonaAvatarUrl } from "@/lib/reviews/avatar";

function avatarInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("tr-TR");
}

function stablePaletteIndex(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

/** Oturumdaki kullanıcının avatar tohumu; kabuk, Hesabım ve bağımsız başlık aynı çizimi gösterir. */
export const SELF_AVATAR_SEED = "profile-self";

export function PersonaAvatar({
  name,
  seed,
  className,
  size,
  initialsOnly = false,
}: {
  name: string;
  seed?: string;
  className?: string;
  size?: number;
  /** Müşteri yorumlarında çizim yerine baş harf (2026-12-13 denetim G): yorumcu gerçek bir kişidir, karakter çizimi değil. */
  initialsOnly?: boolean;
}) {
  const avatarSeed = seed ?? `person-${name.toLocaleLowerCase("tr-TR").replace(/\s+/g, "-")}`;
  const style = size ? { width: size, height: size } : undefined;

  return (
    <span className={cn("persona-avatar", className)} style={style} aria-hidden="true">
      <span>{avatarInitials(name) || "?"}</span>
      {initialsOnly ? null : <>
      {/* DiceBear Personas is the shared deterministic identity artwork for product users. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={createPersonaAvatarUrl(avatarSeed, stablePaletteIndex(avatarSeed))}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
      </>}
    </span>
  );
}
