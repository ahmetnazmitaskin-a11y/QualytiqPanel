CREATE TABLE `org_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`period` text NOT NULL,
	`author` text NOT NULL,
	`pages` integer DEFAULT 1 NOT NULL,
	`size` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`content` text,
	`schedule_id` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `org_reports_org_idx` ON `org_reports` (`org_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `report_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`cadence` text NOT NULL,
	`day` integer DEFAULT 0 NOT NULL,
	`month` integer DEFAULT 0 NOT NULL,
	`time` text DEFAULT '09:00' NOT NULL,
	`scope` text DEFAULT 'Tüm şubeler' NOT NULL,
	`format` text DEFAULT 'PDF' NOT NULL,
	`recipients` text DEFAULT '[]' NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`next_run_at` text,
	`last_run_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `report_schedules_org_idx` ON `report_schedules` (`org_id`);--> statement-breakpoint
CREATE INDEX `report_schedules_next_idx` ON `report_schedules` (`active`,`next_run_at`);