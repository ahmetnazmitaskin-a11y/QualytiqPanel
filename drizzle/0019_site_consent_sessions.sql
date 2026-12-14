CREATE TABLE `site_consents` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`consent_id` text NOT NULL,
	`decision` text NOT NULL,
	`analytics` integer DEFAULT 0 NOT NULL,
	`replay` integer DEFAULT 0 NOT NULL,
	`version` text NOT NULL,
	`locale` text DEFAULT 'tr' NOT NULL,
	`device` text DEFAULT 'desktop' NOT NULL,
	`path` text DEFAULT '/' NOT NULL,
	`day` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_consents_day_idx` ON `site_consents` (`day`,`decision`);--> statement-breakpoint
CREATE INDEX `site_consents_consent_idx` ON `site_consents` (`consent_id`);--> statement-breakpoint
CREATE TABLE `site_session_chunks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` text NOT NULL,
	`seq` integer NOT NULL,
	`created_at` text NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `site_session_chunks_seq_idx` ON `site_session_chunks` (`session_id`,`seq`);--> statement-breakpoint
CREATE TABLE `site_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`visitor_hash` text NOT NULL,
	`day` text NOT NULL,
	`started_at` text NOT NULL,
	`last_at` text NOT NULL,
	`duration_ms` integer DEFAULT 0 NOT NULL,
	`pages` integer DEFAULT 1 NOT NULL,
	`events` integer DEFAULT 0 NOT NULL,
	`clicks` integer DEFAULT 0 NOT NULL,
	`rage_clicks` integer DEFAULT 0 NOT NULL,
	`max_scroll` integer DEFAULT 0 NOT NULL,
	`replay` integer DEFAULT 0 NOT NULL,
	`bytes` integer DEFAULT 0 NOT NULL,
	`device` text DEFAULT 'desktop' NOT NULL,
	`locale` text DEFAULT 'tr' NOT NULL,
	`viewport_w` integer DEFAULT 0 NOT NULL,
	`viewport_h` integer DEFAULT 0 NOT NULL,
	`entry_path` text NOT NULL,
	`exit_path` text NOT NULL,
	`source` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE INDEX `site_sessions_day_idx` ON `site_sessions` (`day`);--> statement-breakpoint
CREATE INDEX `site_sessions_visitor_idx` ON `site_sessions` (`day`,`visitor_hash`);