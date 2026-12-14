ALTER TABLE `customer_clients` ADD `auth_method` text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `password_hash` text;--> statement-breakpoint
ALTER TABLE `platform_users` ADD `password_salt` text;