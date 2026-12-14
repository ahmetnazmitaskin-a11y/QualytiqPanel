"use client";

import { customerFetch } from "@/lib/customer/client";
import { refreshLiveData } from "@/lib/live-data";

/* Entegrasyon kataloğu ve bağlantı istekleri (sunucu: lib/integrations/server.ts). */

export type IntegrationLocation = { name: string; title: string; branch: string; enabled: boolean };
export type IntegrationProvider = {
  provider: string;
  platform: string;
  auth: "oauth" | "form";
  /** Sunucuda platform anahtarları tanımlı mı; değilse bağlantı talep olarak iletilir. */
  configured: boolean;
  /** Giden entegrasyon (Slack, Zapier): olayları webhook adresine gönderir, yorum okumaz. */
  outbound?: boolean;
  fields: { key: string; label: string; hint: string; multiline?: boolean; secret?: boolean; maxLength?: number }[];
  replies: "api" | "moderated" | "manual";
  connection: { status: string; account: string | null; live: boolean; lastSyncAt: string | null; error: string | null; syncCount: number; branch: string | null; locations: IntegrationLocation[] | null } | null;
};

export const listIntegrations = async () => (await customerFetch<{ providers: IntegrationProvider[] }>("integrations")).providers;

/** OAuth platformları için izin ekranının adresini alır; çağıran sayfa bu adrese gider. */
export const startIntegrationOAuth = (provider: string, body: Record<string, string>) => customerFetch<{ url: string }>(`integrations/${provider}/oauth`, { body });

export async function connectIntegration(provider: string, body: Record<string, string>) {
  const result = await customerFetch<{ ok: true; account: string; fetched: number; added: number; queued: number }>(`integrations/${provider}/connect`, { body });
  await refreshLiveData();
  return result;
}

export async function syncIntegration(provider: string) {
  const result = await customerFetch<{ fetched: number; added: number; updated: number; queued: number }>(`integrations/${provider}/sync`, { body: {} });
  await refreshLiveData();
  return result;
}

export const updateIntegration = (provider: string, body: { branch?: string; locations?: { name: string; branch: string; enabled: boolean }[] }) =>
  customerFetch<{ ok: true }>(`integrations/${provider}/config`, { body });
