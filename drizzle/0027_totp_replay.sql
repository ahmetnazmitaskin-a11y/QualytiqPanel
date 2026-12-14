-- Son kullanılan TOTP zaman adımı: aynı doğrulama kodu geçerlilik penceresinde ikinci kez kabul edilmez.
ALTER TABLE `platform_users` ADD `totp_last_step` integer;
--> statement-breakpoint
ALTER TABLE `admin_users` ADD `totp_last_step` integer;
