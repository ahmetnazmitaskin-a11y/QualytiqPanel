-- İki adımlı doğrulama adımının hangi girişten açıldığı: 'access' (şifre sıfırlama/giriş bağlantısı) adım bitince aynı yöntemle bağlanır.
ALTER TABLE `login_challenges` ADD `auth_method` text;
