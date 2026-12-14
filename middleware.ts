import { NextResponse, type NextRequest } from "next/server";
import { getD1 } from "@/lib/admin/server/runtime";
import { maintenanceScopeFor, readMaintenance, type MaintenanceInfo, type MaintenanceScope } from "@/lib/maintenance";

/*
 * Bakım modu kapısı: bakımdaki taraf (site veya müşteri paneli) /bakim ekranını gösterir, adres çubuğu değişmez.
 * Ayarlar her istekte okunmasın diye 10 sn önbelleklenir; yönetim paneli, API ve durum sayfası hiç etkilenmez.
 */

let cache: { at: number; value: Record<MaintenanceScope, MaintenanceInfo> } | null = null;

async function state() {
  if (cache && Date.now() - cache.at < 10_000) return cache.value;
  try {
    const value = await readMaintenance(await getD1());
    cache = { at: Date.now(), value };
    return value;
  } catch {
    // Veritabanına ulaşılamıyorsa siteyi kapatmayız; sayfanın kendi hata ekranı devreye girer.
    return null;
  }
}

export async function middleware(request: NextRequest) {
  const scope = maintenanceScopeFor(request.nextUrl.pathname);
  if (!scope) return NextResponse.next();
  const current = await state();
  if (!current?.[scope].on) return NextResponse.next();
  const target = new URL("/bakim", request.url);
  target.searchParams.set("scope", scope);
  target.searchParams.set("from", request.nextUrl.pathname);
  return NextResponse.rewrite(target);
}

export const config = {
  matcher: ["/((?!api|admin|_vinext|_next|assets|brand|og|bakim|status).*)"],
};
