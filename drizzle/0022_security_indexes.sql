CREATE INDEX `customer_clients_user_idx` ON `customer_clients` (`user_id`);--> statement-breakpoint
CREATE INDEX `admin_login_attempts_created_idx` ON `admin_login_attempts` (`created_at`);--> statement-breakpoint
CREATE INDEX `admin_sessions_expires_idx` ON `admin_sessions` (`expires_at`);
