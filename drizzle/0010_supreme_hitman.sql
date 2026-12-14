CREATE TABLE `review_audits` (
	`review_id` integer PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`verdict` text NOT NULL,
	`issues` text DEFAULT '[]' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`outcome` text,
	`reasons` text DEFAULT '[]' NOT NULL,
	`reply` text DEFAULT '' NOT NULL,
	`admin_email` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `review_audits_org_idx` ON `review_audits` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `review_dataset` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`source` text NOT NULL,
	`source_id` integer NOT NULL,
	`label` text NOT NULL,
	`text` text NOT NULL,
	`batch` integer,
	`review_id` integer,
	`sent_at` text
);
--> statement-breakpoint
CREATE INDEX `review_dataset_source_idx` ON `review_dataset` (`source`,`source_id`);--> statement-breakpoint
CREATE INDEX `review_dataset_batch_idx` ON `review_dataset` (`batch`);