CREATE TABLE `ai_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`day` text NOT NULL,
	`org_id` text,
	`user_id` text,
	`user_email` text DEFAULT '' NOT NULL,
	`feature` text NOT NULL,
	`model` text NOT NULL,
	`service_tier` text NOT NULL,
	`rounds` integer DEFAULT 1 NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`cached_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`reasoning_tokens` integer DEFAULT 0 NOT NULL,
	`cost_micros` integer DEFAULT 0 NOT NULL,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`error_code` text
);
--> statement-breakpoint
CREATE INDEX `ai_requests_day_idx` ON `ai_requests` (`day`);--> statement-breakpoint
CREATE INDEX `ai_requests_org_idx` ON `ai_requests` (`org_id`);--> statement-breakpoint
CREATE INDEX `ai_requests_user_idx` ON `ai_requests` (`user_id`);--> statement-breakpoint
CREATE TABLE `customer_clients` (
	`client_hash` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `customer_clients_org_idx` ON `customer_clients` (`org_id`);--> statement-breakpoint
CREATE TABLE `openai_costs_daily` (
	`day` text PRIMARY KEY NOT NULL,
	`amount_micros` integer NOT NULL,
	`line_items` text DEFAULT '[]' NOT NULL,
	`fetched_at` text NOT NULL
);
