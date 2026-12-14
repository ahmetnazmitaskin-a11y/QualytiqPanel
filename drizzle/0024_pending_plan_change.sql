-- Paket düşürme sonraki yenilemede uygulanır: hedef paket ve süre burada bekler, zamanlanmış görev yenilemeden hemen önce Paddle'a işler.
ALTER TABLE `organizations` ADD `pending_plan` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `pending_cycle` text;
