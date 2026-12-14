-- Yenileme ödeme yöntemi (2026-12-11, kullanıcı kararı): abonelik varsayılan olarak karttan yenilenir; kullanıcı cüzdanı seçebilir.
-- Kartla yenileme başarısız olursa bakiye yetiyorsa tutar otomatik cüzdandan alınır.
ALTER TABLE `organizations` ADD `renew_method` text DEFAULT 'card' NOT NULL;
