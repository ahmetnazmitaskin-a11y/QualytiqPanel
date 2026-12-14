/*
 * Bağlantının gerçek durumu. integration_connections.status yalnız son yazılan değerdir: kimlik bilgisi hiç
 * kaydedilmemiş ya da günlerdir okuma yapılmamış bir bağlantı "connected" görünebiliyordu. Yönetim ekranları
 * (entegrasyon sağlığı, işletme listesi ve ayrıntısı, genel bakış, sistem durumu) durumu buradan okur.
 *
 *   error  → platform hata verdi ya da bağlantıda kimlik bilgisi yok (işletme yeniden bağlamalı)
 *   stale  → bağlı ama 48 saattir başarılı okuma yok (zamanlanmış okuma çalışmıyor olabilir)
 *   connected / disabled / disconnected → olduğu gibi
 */

export const STALE_HOURS = 48;

const staleSince = () => new Date(Date.now() - STALE_HOURS * 3_600_000).toISOString();

/** Etkin durum için SQL ifadesi; `alias` integration_connections tablosunun takma adıdır. */
export function healthSql(alias = "i") {
  return `CASE WHEN ${alias}.status = 'connected' AND (${alias}.config IS NULL OR ${alias}.config = '') THEN 'error'
    WHEN ${alias}.status = 'connected' AND (${alias}.last_sync_at IS NULL OR ${alias}.last_sync_at < '${staleSince()}') THEN 'stale'
    ELSE ${alias}.status END`;
}

/** Etkin durumun açıklaması (hata metni yoksa nedenini söyler). */
export function healthNoteSql(alias = "i") {
  return `CASE WHEN ${alias}.status = 'connected' AND (${alias}.config IS NULL OR ${alias}.config = '') THEN 'Kimlik bilgisi kayıtlı değil; işletmenin platformu yeniden bağlaması gerekir.'
    WHEN ${alias}.status = 'connected' AND (${alias}.last_sync_at IS NULL OR ${alias}.last_sync_at < '${staleSince()}') THEN 'Son ${STALE_HOURS} saatte başarılı okuma yok.'
    ELSE ${alias}.error END`;
}
