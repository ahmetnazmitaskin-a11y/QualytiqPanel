CREATE TABLE `site_pageviews` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`path` text NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	`locale` text DEFAULT 'tr' NOT NULL,
	`device` text DEFAULT 'desktop' NOT NULL,
	`visitor_hash` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_pageviews_day_visitor_idx` ON `site_pageviews` (`day`,`visitor_hash`);--> statement-breakpoint
CREATE INDEX `site_pageviews_path_day_idx` ON `site_pageviews` (`path`,`day`);