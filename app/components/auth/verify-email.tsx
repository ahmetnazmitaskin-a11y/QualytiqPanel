"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MailCheck } from "../site/icons";
import { Button } from "@/components/ui/button";
import { customerFetch } from "@/lib/customer/client";
import { AuthHead, AuthShell, FormMessage, Spinner, styles } from "./auth-kit";

/*
 * E-posta doğrulama bağlantısı (/verify-email?t=<kod>). Kod adres çubuğundan okunur ve hemen adresten silinir (geçmişte ve
 * yönlendiren başlığında kalmaz); sunucuya bir kez gönderilir (lib/customer/verification.ts). Oturum gerektirmez.
 */
export function VerifyEmailScreen() {
  const [state, setState] = useState<{ status: "pending" | "done" | "error"; message?: string; email?: string }>({ status: "pending" });
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.search).get("t") ?? "";
    window.history.replaceState(null, "", "/verify-email");
    (async () => {
      try {
        const result = await customerFetch<{ ok: true; email: string }>("auth/verify-email", { body: { token } });
        setState({ status: "done", email: result.email });
      } catch (failure) {
        setState({ status: "error", message: failure instanceof Error ? failure.message : "Bağlantı doğrulanamadı." });
      }
    })();
  }, []);
  const title = state.status === "done" ? "E-posta adresiniz doğrulandı" : state.status === "error" ? "Bağlantı kullanılamıyor" : "Adresiniz doğrulanıyor";
  const description = state.status === "done" ? `${state.email ?? "Adresiniz"} artık hesabınızın doğrulanmış adresi.` : state.status === "error" ? "Panelde oturum açıkken yeni doğrulama bağlantısı isteyebilirsiniz." : "Bağlantı kontrol ediliyor.";
  return (
    <AuthShell>
      <div className={styles.cardBody}>
        <AuthHead icon={<MailCheck size={22} />} title={title} description={description} />
        {state.status === "pending" ? (
          <div className={styles.claimStatus} role="status"><Spinner /><span className="sr-only">Bağlantı doğrulanıyor</span></div>
        ) : (
          <div className={styles.stack}>
            {state.status === "error" ? <FormMessage>{state.message}</FormMessage> : <FormMessage tone="info">Teşekkürler. Hesap bildirimleri ve şifre sıfırlama e-postaları bu adrese gider.</FormMessage>}
            <Button asChild className={styles.primary}><Link href="/dashboard">Panele git</Link></Button>
          </div>
        )}
      </div>
    </AuthShell>
  );
}
