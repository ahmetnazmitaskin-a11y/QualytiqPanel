CREATE TABLE `demo_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`ip_hash` text NOT NULL,
	`sector` text NOT NULL,
	`stars` integer NOT NULL,
	`review` text NOT NULL,
	`status` text NOT NULL,
	`nodes` text DEFAULT '{}' NOT NULL,
	`result` text,
	`error` text,
	`created_at` text NOT NULL,
	`finished_at` text
);
--> statement-breakpoint
CREATE INDEX `demo_runs_ip_idx` ON `demo_runs` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `demo_runs_created_idx` ON `demo_runs` (`created_at`);--> statement-breakpoint
CREATE TABLE `site_leads` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`topic` text NOT NULL,
	`branches` text DEFAULT '' NOT NULL,
	`message` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`ip_hash` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_leads_created_idx` ON `site_leads` (`created_at`);