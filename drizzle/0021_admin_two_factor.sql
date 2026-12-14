ALTER TABLE `admin_users` ADD `totp_secret` text;--> statement-breakpoint
ALTER TABLE `admin_users` ADD `totp_enabled_at` text;--> statement-breakpoint
ALTER TABLE `admin_users` ADD `recovery_codes` text;