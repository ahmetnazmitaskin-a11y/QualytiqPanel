CREATE TABLE `ai_decision_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`decision_id` text NOT NULL,
	`org_id` text NOT NULL,
	`review_id` integer NOT NULL,
	`action` text NOT NULL,
	`actor` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_decision_events_org_idx` ON `ai_decision_events` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ai_decision_events_decision_idx` ON `ai_decision_events` (`decision_id`);--> statement-breakpoint
CREATE TABLE `ai_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`review_id` integer NOT NULL,
	`job_id` text NOT NULL,
	`review_hash` text NOT NULL,
	`outcome` text NOT NULL,
	`reason_codes` text NOT NULL,
	`urgent` integer DEFAULT 0 NOT NULL,
	`scores` text DEFAULT '{}' NOT NULL,
	`model_path` text NOT NULL,
	`pipeline_version` text NOT NULL,
	`prompt_version` text NOT NULL,
	`policy_version` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_decisions_org_idx` ON `ai_decisions` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ai_decisions_review_idx` ON `ai_decisions` (`review_id`);--> statement-breakpoint
CREATE TABLE `location_crisis` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`branch` text NOT NULL,
	`review_count` integer NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`ended_by` text
);
--> statement-breakpoint
CREATE INDEX `location_crisis_org_idx` ON `location_crisis` (`org_id`,`branch`);--> statement-breakpoint
ALTER TABLE `reviews` ADD `decision_outcome` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `decision_reasons` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `decision_urgent` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `decision_id` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `review_hash` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `publish_at` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `imported` integer DEFAULT 0 NOT NULL;