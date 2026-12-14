-- Paddle olaylarının oluşma zamanı: geç gelen eski abonelik olayı yeni durumu ezmesin diye karşılaştırılır.
ALTER TABLE `paddle_events` ADD `occurred_at` text;
