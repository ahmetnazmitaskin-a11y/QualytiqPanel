CREATE TABLE `access_codes` (
	`code_hash` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_by` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ai_insights` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`period` text NOT NULL,
	`payload` text NOT NULL,
	`model` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_insights_org_idx` ON `ai_insights` (`org_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `org_settings` (
	`org_id` text PRIMARY KEY NOT NULL,
	`settings` text DEFAULT '{}' NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`org_id` text NOT NULL,
	`platform` text NOT NULL,
	`external_id` text,
	`branch` text NOT NULL,
	`author` text NOT NULL,
	`rating` integer NOT NULL,
	`text` text DEFAULT '' NOT NULL,
	`language` text DEFAULT 'tr' NOT NULL,
	`review_at` text NOT NULL,
	`received_at` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`sentiment` text,
	`priority` text,
	`topic` text,
	`topics` text DEFAULT '[]' NOT NULL,
	`keywords` text DEFAULT '[]' NOT NULL,
	`risk_level` text DEFAULT 'none' NOT NULL,
	`risk_category` text,
	`risk_reason` text,
	`confidence` integer,
	`analysis_model` text,
	`analyzed_at` text,
	`draft` text,
	`draft_confidence` integer,
	`draft_model` text,
	`draft_at` text,
	`reply` text,
	`reply_source` text,
	`replied_at` text,
	`replied_by` text,
	`archive_reason` text,
	`is_test` integer DEFAULT 0 NOT NULL,
	`ai_error` text
);
--> statement-breakpoint
CREATE INDEX `reviews_org_idx` ON `reviews` (`org_id`,`review_at`);--> statement-breakpoint
CREATE INDEX `reviews_status_idx` ON `reviews` (`org_id`,`status`);