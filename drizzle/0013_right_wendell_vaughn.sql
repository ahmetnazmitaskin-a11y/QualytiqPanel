CREATE TABLE `email_log` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text,
	`to_email` text NOT NULL,
	`template` text NOT NULL,
	`subject` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`provider_id` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `email_log_created_idx` ON `email_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `email_log_org_idx` ON `email_log` (`org_id`);--> statement-breakpoint
CREATE TABLE `login_challenges` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`org_id` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires_at` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `paddle_events` (
	`event_id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`org_id` text,
	`processed_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `integration_connections` ADD `config` text;--> statement-breakpoint
ALTER TABLE `integration_connections` ADD `account` text;--> statement-breakpoint
ALTER TABLE `integration_connections` ADD `cursor` text;--> statement-breakpoint
ALTER TABLE `invoices` ADD `provider_ref` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `paddle_customer_id` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `paddle_subscription_id` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `payment_method` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `auto_renew` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `scheduled_change` text;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `title` text;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `phone` text;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `preferences` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `totp_secret` text;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `recovery_codes` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `external_url` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `publish_state` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `publish_error` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `published_at` text;