"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Birleştirilen eski alt sayfaların adresi bozulmasın diye yeni yerine yönlendirir (geçmişe kayıt eklemez). */
export function RouteRedirect({ to }: { to: string }) {
  const router = useRouter();
  useEffect(() => { router.replace(to); }, [router, to]);
  return null;
}
