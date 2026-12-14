-- Ek satın alımlar (2026-12-10): paketlerde şube sınırı (en fazla 5, Enterprise sınırsız) ve satın alınan ek şube adedi.
ALTER TABLE `plans` ADD `branches` integer;--> statement-breakpoint
UPDATE `plans` SET `branches` = CASE `key` WHEN 'trial' THEN 1 WHEN 'starter' THEN 1 WHEN 'growth' THEN 3 WHEN 'pro' THEN 5 ELSE 999 END WHERE `branches` IS NULL;--> statement-breakpoint
ALTER TABLE `organizations` ADD `extra_branches` integer DEFAULT 0 NOT NULL;
