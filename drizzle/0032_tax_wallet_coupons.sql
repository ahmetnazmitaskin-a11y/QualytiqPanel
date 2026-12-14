-- Vergi oranları ve cüzdan kuponları (2026-12-11, kullanıcı kararı).
-- Ödeme ekranlarında fatura ülkesine göre tahmini vergi gösterilir; Türkiye, Almanya ve ABD varsayılan, diğer ülkeler /admin › Vergiler'den eklenir.
-- Cüzdan kuponu: /admin'de oluşturulan kod müşteri cüzdanına hediye kredi yükler (her işletme bir kodu bir kez kullanır).
CREATE TABLE IF NOT EXISTS `tax_rates` (
  `country` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `label` text NOT NULL,
  `rate` real NOT NULL,
  `active` integer DEFAULT 1 NOT NULL,
  `updated_at` text NOT NULL
);--> statement-breakpoint
INSERT OR IGNORE INTO `tax_rates` (`country`, `name`, `label`, `rate`, `active`, `updated_at`) VALUES ('TR', 'Türkiye', 'KDV', 20, 1, '2026-12-11T00:00:00.000Z');--> statement-breakpoint
INSERT OR IGNORE INTO `tax_rates` (`country`, `name`, `label`, `rate`, `active`, `updated_at`) VALUES ('DE', 'Almanya', 'USt.', 19, 1, '2026-12-11T00:00:00.000Z');--> statement-breakpoint
INSERT OR IGNORE INTO `tax_rates` (`country`, `name`, `label`, `rate`, `active`, `updated_at`) VALUES ('US', 'ABD', 'Sales tax', 0, 1, '2026-12-11T00:00:00.000Z');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `wallet_coupons` (
  `code` text PRIMARY KEY NOT NULL,
  `description` text DEFAULT '' NOT NULL,
  `amount_cents` integer NOT NULL,
  `max_redemptions` integer,
  `redemptions` integer DEFAULT 0 NOT NULL,
  `expires_at` text,
  `active` integer DEFAULT 1 NOT NULL,
  `created_by` text,
  `created_at` text NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `wallet_coupon_redemptions` (
  `code` text NOT NULL,
  `org_id` text NOT NULL,
  `amount_cents` integer NOT NULL,
  `created_at` text NOT NULL,
  PRIMARY KEY (`code`, `org_id`)
);
