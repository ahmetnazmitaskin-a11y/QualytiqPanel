-- Paddle ödeme penceresini fatura bilgileriyle önceden doldurmak için müşterinin Paddle adres ve işletme kayıtları.
ALTER TABLE `organizations` ADD `paddle_address_id` text;--> statement-breakpoint
ALTER TABLE `organizations` ADD `paddle_business_id` text;
