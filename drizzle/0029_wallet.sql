-- Cüzdan ve davet kampanyası (2026-12-11): sabit tutarlı yüklemeler (20/50/100/200 USD, %3–%10 indirim), davet ödülü cüzdana.
ALTER TABLE `organizations` ADD `wallet_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `referral_code` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `referred_by` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `referral_rewarded_at` text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `organizations_referral_code_idx` ON `organizations` (`referral_code`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `wallet_transactions` (
  `id` text PRIMARY KEY NOT NULL,
  `org_id` text NOT NULL,
  `kind` text NOT NULL,
  `amount_cents` integer NOT NULL,
  `paid_cents` integer DEFAULT 0 NOT NULL,
  `note` text DEFAULT '' NOT NULL,
  `provider_ref` text,
  `created_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `wallet_transactions_org_idx` ON `wallet_transactions` (`org_id`, `created_at`);
