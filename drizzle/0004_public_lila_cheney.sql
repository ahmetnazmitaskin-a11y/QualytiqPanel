CREATE TABLE `ai_evaluations` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`admin_email` text NOT NULL,
	`org_id` text,
	`review` text NOT NULL,
	`trace` text NOT NULL,
	`final_reply` text DEFAULT '' NOT NULL,
	`verdict` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`model` text NOT NULL,
	`cost_micros` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ai_evaluations_created_idx` ON `ai_evaluations` (`created_at`);--> statement-breakpoint
ALTER TABLE `organizations` ADD `queue_lock_until` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `pipeline_status` text DEFAULT 'idle' NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `pipeline_note` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `pipeline_step_at` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `pipeline_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `pipeline_log` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `queued_at` text;--> statement-breakpoint
ALTER TABLE `reviews` ADD `quality_score` integer;