ALTER TABLE `reviews` ADD `draft_history` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `reviews` ADD `user_feedback` text;