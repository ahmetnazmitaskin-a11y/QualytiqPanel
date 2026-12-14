CREATE TABLE `help_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`helpful` integer NOT NULL,
	`voter_hash` text NOT NULL,
	`day` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `help_feedback_vote_idx` ON `help_feedback` (`slug`,`voter_hash`,`day`);--> statement-breakpoint
CREATE INDEX `help_feedback_slug_idx` ON `help_feedback` (`slug`);--> statement-breakpoint
CREATE TABLE `rate_limit_hits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`key` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rate_limit_hits_key_idx` ON `rate_limit_hits` (`key`,`created_at`);--> statement-breakpoint
ALTER TABLE `customer_clients` ADD `cookie_hash` text;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `email_verified_at` text;