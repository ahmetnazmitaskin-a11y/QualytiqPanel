CREATE TABLE `admin_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`org_id` text,
	`assignee_id` text,
	`priority` text NOT NULL,
	`status` text NOT NULL,
	`due_at` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`done_at` text
);
--> statement-breakpoint
CREATE INDEX `admin_tasks_status_idx` ON `admin_tasks` (`status`);--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`channel` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`audience` text NOT NULL,
	`recipients` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`scheduled_at` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `coupon_redemptions` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`org_id` text NOT NULL,
	`discount_cents` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coupon_redemptions_code_idx` ON `coupon_redemptions` (`code`);--> statement-breakpoint
CREATE TABLE `coupons` (
	`code` text PRIMARY KEY NOT NULL,
	`description` text NOT NULL,
	`kind` text NOT NULL,
	`value` integer NOT NULL,
	`duration` text NOT NULL,
	`duration_months` integer,
	`max_redemptions` integer,
	`redemptions` integer DEFAULT 0 NOT NULL,
	`plans` text DEFAULT 'all' NOT NULL,
	`expires_at` text,
	`active` integer DEFAULT 1 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `email_templates` (
	`key` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`variables` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE TABLE `incident_updates` (
	`id` text PRIMARY KEY NOT NULL,
	`incident_id` text NOT NULL,
	`status` text NOT NULL,
	`body` text NOT NULL,
	`author` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `incident_updates_incident_idx` ON `incident_updates` (`incident_id`);--> statement-breakpoint
CREATE TABLE `incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`impact` text NOT NULL,
	`status` text NOT NULL,
	`components` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`resolved_at` text
);
--> statement-breakpoint
CREATE TABLE `ip_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`rule` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mrr_events` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`type` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`mrr_after_cents` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mrr_events_created_idx` ON `mrr_events` (`created_at`);--> statement-breakpoint
CREATE INDEX `mrr_events_org_idx` ON `mrr_events` (`org_id`);--> statement-breakpoint
CREATE TABLE `org_branches` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`city` text NOT NULL,
	`rating_x100` integer NOT NULL,
	`reviews_30d` integer NOT NULL,
	`response_rate` integer NOT NULL,
	`platforms` integer NOT NULL,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `org_branches_org_idx` ON `org_branches` (`org_id`);--> statement-breakpoint
CREATE TABLE `org_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`author` text NOT NULL,
	`author_id` text,
	`body` text NOT NULL,
	`pinned` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `org_notes_org_idx` ON `org_notes` (`org_id`);--> statement-breakpoint
CREATE TABLE `user_logins` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`ip` text NOT NULL,
	`device` text NOT NULL,
	`method` text NOT NULL,
	`success` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `user_logins_user_idx` ON `user_logins` (`user_id`);--> statement-breakpoint
CREATE TABLE `user_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`device` text NOT NULL,
	`ip` text NOT NULL,
	`location` text NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`revoked_at` text
);
--> statement-breakpoint
CREATE INDEX `user_sessions_user_idx` ON `user_sessions` (`user_id`);--> statement-breakpoint
ALTER TABLE `organizations` ADD `tags` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `account_manager_id` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `custom_user_limit` integer;--> statement-breakpoint
ALTER TABLE `organizations` ADD `custom_branch_limit` integer;--> statement-breakpoint
ALTER TABLE `organizations` ADD `churn_reason` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `cancelled_at` text;