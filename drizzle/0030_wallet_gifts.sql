-- Cüzdan v2 (2026-12-11, kullanıcı kararı): ödenmiş bakiye (wallet_cents) ile hediye kredi (gift_cents) ayrı; hediyeler 14 gün bekler,
-- 12 ayda sona erer. Davet: kayıt + ilk entegrasyon iki tarafa 1 $, davet edilenin paket alımı davet edene 10 $. Cüzdanla paket ödemesi.
ALTER TABLE `organizations` ADD `gift_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `referral_signup_rewarded_at` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `wallet_plan` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `status` text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `source` text DEFAULT 'paid' NOT NULL;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `available_at` text;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `expires_at` text;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `remaining_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `ref_org_id` text;--> statement-breakpoint
ALTER TABLE `wallet_transactions` ADD `flag` text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `wallet_transactions_status_idx` ON `wallet_transactions` (`status`, `available_at`);
