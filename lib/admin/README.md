# Qualytiq platform yönetimi (`/admin`)

Qualytiq ekibinin tüm müşterileri yönettiği iç panel. Müşteri panelinden (`/dashboard`) tamamen ayrıdır; veriler Cloudflare D1'de tutulur ve her değiştiren işlem denetim kaydına yazılır.

```
app/admin/page.tsx, app/admin/[...section]/page.tsx   → AdminApp (istemci)
app/components/admin/*                                 → kabuk, bölümler, stil
app/api/admin/[...path]/route.ts                       → lib/admin/server/handlers.ts (yönlendirici)
lib/admin/server/{runtime,auth,bootstrap,seed}.ts      → D1, gizli değerler, oturum, kurulum, başlangıç yapılandırması (paket, bayrak, ayar)
lib/admin/server/http.ts                               → ortak doğrulayıcılar, sorgu yardımcıları, MRR hareketi kaydı
lib/admin/server/orgs.ts                               → işletme, not, kullanıcı ayrıntısı uçları
lib/admin/server/growth.ts                             → gelir analitiği, MRR serisi, sağlık listesi, kuponlar
lib/admin/server/engage.ts                             → görevler, e-posta şablonları, kampanyalar, global arama
lib/admin/server/system.ts, ip-rules.ts                → sistem durumu, olaylar, güvenlik, IP kuralları
lib/admin/server/seed-extra.ts                         → sistem e-posta şablonları (email_templates boşsa)
lib/admin/server/ai-costs.ts                           → AI kullanımı ve maliyet, OpenAI Costs API eşitlemesi
lib/admin/server/demo.ts                               → Demo ve test: test yorumu, AI örnek yorum, Pro demo hesabı, giriş bağlantısı
lib/admin/server/ai-lab.ts                             → AI test laboratuvarı: adım adım SSE akışı, doğru/yanlış değerlendirme kaydı
lib/ai/server.ts                                       → AI çekirdeği: tek model, görev başı effort, flex, yapılandırılmış JSON, akış, maliyet kaydı
lib/reviews/pipeline.ts                                → işletme başı yorum kuyruğu ve adım hattı (Envanter §8.2)
lib/reviews/{server,customer-api,analytics}.ts         → yorum kaydı, yayın, içgörü, rapor özeti, göstergeler
lib/customer/server.ts, app/api/customer/[...path]     → müşteri paneli köprüsü: eşitleme, AI hakkı, destek talepleri, AI istek kaydı
lib/admin/permissions.ts                               → roller, yetkiler, etiketler, doğrulayıcılar (testli)
lib/admin/health.ts                                    → sağlık skoru, IP/CIDR eşleme (testli, saf)
db/schema.ts + drizzle/*.sql                           → veri modeli ve migration
```

## Kurulum

1. `.openai/hosting.json` içinde `"d1": "DB"` (açık).
2. İlk Owner hesabı gizli değerlerden oluşturulur (yalnız veritabanında hiç yönetici yokken):
   - Yerel: `.env.local` → `ADMIN_EMAIL`, `ADMIN_PASSWORD` (en az 12 karakter, harf ve rakam).
   - Cloudflare: `npx wrangler secret put ADMIN_EMAIL` ve `npx wrangler secret put ADMIN_PASSWORD`.
   İlk girişten sonra şifreyi `/admin/settings#account` üzerinden değiştirin; gizli değer yalnız ilk kurulumda okunur.
3. Şema değişince `npm run db:generate` ile yeni migration üretin. Yayında platform `drizzle/*.sql` dosyalarını uygular; yerelde `bootstrap.ts` aynı SQL'i `IF NOT EXISTS` ile ilk istekte çalıştırır ve tablolar boşsa yalnız ürün yapılandırmasını (paketler, özellik bayrakları, sistem ayarları, e-posta şablonları) yazar; müşteri verisi üretmez. Yerel veritabanını sıfırlamak için sunucuyu durdurup `.wrangler/state/v3/d1` klasörünü silin.
4. Yanıt motoru için OpenRouter anahtarı: yerelde `.env.local` → `OPENROUTER_API_KEY`, Cloudflare'de `npx wrangler secret put OPENROUTER_API_KEY`. Anahtar yokken veya kredi bitince yorumlar engellenmez, kuyrukta bekler.
5. Yerelde `/admin` için `npm run dev` kullanın (miniflare D1, `.wrangler/state`). `vinext start` Node'da çalıştığı için D1 bağlaması yoktur; API 503 döner.

## Bölümler

| Grup | Bölüm | İçerik |
| --- | --- | --- |
| Genel | Genel bakış, Görevlerim | KPI'lar, 12 aylık MRR, bu ayın hareketi, riskli müşteriler, ekip iş yükü; yönetici görevleri (atama, öncelik, son tarih) |
| Müşteriler | İşletmeler, Müşteri sağlığı, Kullanıcılar | Etiket/yönetici filtreli liste; sekmeli ayrıntı (özet, kullanıcılar, abonelik ve kupon, kullanım, şubeler, notlar ve görevler, destek, geçmiş); 0–100 sağlık skoru ve nedenleri; kullanıcı oturumları, girişler, rızalar |
| Gelir | Gelir analitiği, Faturalar, Paketler, Kuponlar | MRR/ARR, ARPA, LTV, kayıp oranı, NRR, deneme dönüşümü, kohort tutma, kayıp nedenleri; tahsilat ve iade; kupon oluşturma ve kullanım |
| Operasyon | Destek talepleri, Entegrasyon sağlığı, AI kullanımı, Demo ve test, AI test laboratuvarı | Müşteri panelinden açılan talepler, yanıt ve iç not, CSV; bağlantı hataları; kişi ve işletme başı AI maliyeti, OpenAI gerçek faturası |
| İletişim ve ürün | Duyurular, Kampanyalar, E-posta şablonları, Özellik bayrakları | Kitle (paket, durum, etiket, rol) ve canlı alıcı tahmini; şablon değişken doğrulaması ve önizleme |
| Uyum ve güvenlik | KVKK, Güvenlik, Denetim kaydı | Başarısız girişler, IP izin/engel kuralları, oturum kapatma, 2FA oranı |
| Site | Site özeti, Sayfalar, Yardım merkezi, Site talepleri, Site ayarları | Çerezsiz ziyaret sayımı (ziyaretçi, görüntüleme, şu an sitede, kaynak, dil, cihaz), kayıt dönüşümü, güvenlik kapısı denemeleri (24 saat); tüm herkese açık sayfalar (`lib/site/pages.ts`, site haritasıyla aynı liste); rehber başına “yardımcı oldu mu?” oyları; site duyurusu, Qubi, iletişim formu, kayıt, canlı deneme ve sayım anahtarları (`lib/site/settings.ts`, `lib/admin/server/site.ts`) |
| Sistem | Sistem durumu, Ayarlar, Yöneticiler | Bileşen kontrolü, olay zaman çizelgesi, veritabanı ve migration'lar |

**MRR hareketleri:** paket/koltuk değişikliği, kupon, askı, iptal, silme ve yeniden etkinleştirme `mrr_events` tablosuna işaretli tutarla yazılır (new, expansion, contraction, churn, reactivation). Aylık seri bugünkü MRR'den geriye doğru hesaplanır; son ayın kapanışı her zaman bugünkü MRR'ye eşittir. İptal bir kayıp nedeni (`CHURN_REASONS`) ister.

## Müşteri paneli köprüsü ve AI maliyeti

- **Hesap girişi** (`lib/customer/auth.ts`): tarayıcı rastgele bir istemci anahtarı üretir; oturum, bu anahtarın bir kullanıcıya bağlanmasıdır (`customer_clients`, veritabanında yalnız SHA-256 özeti). Kayıt (`auth/signup`) işletmeyi (deneme paketi, `trial_days`, `trial_ai_quota`) ve şifreli Owner'ı açar ya da ekip davet koduyla mevcut işletmeye katar; giriş (`auth/login`) şifreyi doğrular, çıkış (`auth/logout`) bağı siler. Şifreler PBKDF2-SHA256 (100.000 yineleme); 15 dakikada e-posta başına 8 başarısız deneme sınırı. `/api/customer/sync` artık işletme açmaz: bağsız tarayıcıya 401 döner ve panel giriş ekranına yönlenir.
- **Şifre sıfırlama:** e-posta servisi bağlanana kadar `auth/reset-request` destek talebi açar ("Şifre sıfırlama talebi"); ekip kimliği doğrulayıp Demo ve test › Giriş bağlantısı ile (e-posta alanına kullanıcının adresi yazılarak) tek kullanımlık bağlantı üretir. Bağlantıyla açılan oturum 1 saat içinde mevcut şifre olmadan yeni şifre belirler (`/reset-password` veya Hesabım › Güvenlik). Şifre değişince diğer oturumlar kapanır; Hesabım › Güvenlik açık oturumları listeler ve sonlandırır.
- **Ekip** (`lib/customer/team.ts`): üyeler `platform_users` kayıtlarıdır. Davet, "invited" kullanıcı ve 7 gün geçerli `/access/<kod>` bağlantısı üretir (bağlantı yalnız üretildiği anda gösterilir, Davetler'den yenisi alınır); bağlantıyı açan ya da kodla kayıt olan kişi etkinleşir. Rol, askıya alma, kaldırma ve şube kapsamı (`branch_scope`; kapsamlı kullanıcı yalnız o şubelerin yorumlarını görür) yalnız Owner/Admin içindir; askıya alınan veya kaldırılan kullanıcının oturumları kapanır.
- **Raporlar** (`lib/reviews/reports.ts`): arşiv (`org_reports`), aylık rapor hakkı ve otomatik planlar (`report_schedules`, Türkiye saati) sunucudadır. Zamanı gelen plan Cron Trigger'da (veya Raporlar sayfası açılışında) rapor üretip arşive yazar; yönetici özeti effort high.
- **Abonelik geçmişi** (`lib/customer/billing.ts`): faturalar `invoices`, değişiklik geçmişi `mrr_events` kayıtlarından gelir; ödeme yeniden denemesi ve paket değişikliği ödeme sağlayıcısı bağlanana kadar faturalama talebi olarak iletilir.
- Paket, durum, AI hakkı ve kullanıcı/işletme sınırı bu uçtan müşteri paneline döner; /admin'deki değişiklikler panelin bir sonraki eşitlemesinde uygulanır.
- OpenAI'a giden her istek (Qualytiq AI, destek botu, AI yanıt) `ai_requests` tablosuna işletme, kullanıcı, model, katman ve token ayrıntısıyla yazılır; günlük toplam `ai_usage_daily`'ye eklenir. Tahmini maliyet Ayarlar'daki fiyatlarla (USD / 1M token: girdi, önbellekli girdi, çıktı) hesaplanır; flex katmanı yarı fiyattır.
- Gerçek harcama OpenAI Costs API'den (`GET /v1/organization/costs`, günlük, kalem bazında) okunur ve `openai_costs_daily`'ye yazılır. Bunun için **yönetici anahtarı** gerekir: `OPENAI_ADMIN_KEY` (.env.local veya `wrangler secret put OPENAI_ADMIN_KEY`). Veri 6 saatten eskiyse sayfa açılışında, istenirse “OpenAI'dan güncelle” ile yenilenir. OpenAI kişi bazında kırılım vermediği için kişi başı gerçek pay = kişinin tahmini maliyeti × (gerçek toplam ÷ tahmini toplam).
- `ai_daily_request_limit` artık uygulanır: gün içindeki istek sayısı sınıra ulaşınca Qualytiq AI 429 döner. Model sabittir (gpt-6-luna); `ai_model` ayarı değiştirilemez.

## Demo ve test

Yönetici paneli **yalnız yorum gönderir**; yanıtlamayı müşterinin kuyruğu yapar.

- **Test yorumu gönder:** yorum Google İşletme Profili'nden gelmiş gibi kaydedilir (test işaretli) ve işletmenin kuyruğuna girer.
- **AI ile örnek yorum:** gerçekçi yorumları model üretir (effort none) ve aynı kuyruğa alır.
- **Pro demo hesabı:** Pro paketli, `demo` etiketli işletme açılır; ~36 yorum API ile üretilip kuyruğa alınır; analiz ve taslaklar kuyruktan gelir.
- **Kuyruğa yeniden al:** başarısız veya hiç işlenmemiş yanıtsız yorumları (en fazla 100) yeniden sıraya koyar.
- **Giriş bağlantısı:** tek kullanımlık, 24 saat geçerli `/access/<kod>`; bağlantıyı açan tarayıcı işletmenin Owner'ı olarak paneli görür.
- Diğer: içgörü üret, AI hakkını sıfırla, test yorumlarını sil. AI maliyeti hedef işletmeye, kullanıcı olarak yönetici e-postasıyla yazılır.

## AI modelleri

Panelin genel AI görevleri (asistan, AI İçgörüler, rapor özeti) `lib/ai/server.ts` üzerinden gpt-6-luna ile OpenAI'a gider; servis katmanı varsayılan standarttır. Görevler reasoning effort ile ayrışır (Ayarlar → AI modeli, `ai_effort_*`; tavan `EFFORT_CAP`). Yorum yanıtları bu yoldan değil, aşağıdaki yanıt motorundan üretilir.

## Yanıt motoru

Yorum yanıtları `lib/reviews/engine` içindeki **Qualytiq Yanıt Motoru**yla üretilir (qualytiq-yanit-motoru paketi; belgeler `documents/yanit-motoru/`: yanıtlama standardı, puanlama rubriği, test raporu, entegrasyon kılavuzu, Google politika metinleri). Çekirdek (`core/presets.js`, `policies.js`, `engine.js`, `composer.js`) paketten değiştirilmeden alınır ve `globalThis.QPL`'e bağlanır; lint dışıdır. `engine/index.ts` ana sistemin arayüzüdür: işletme profilini panel ayarlarından kurar (`businessProfile`: ad, sektör, şehir, iletişim kanalı = destek e-postası/web sitesi, imza, ton, hitap, emoji, diller, yasaklı/zorunlu ifadeler, özel talimatlar, bilgi bankası, Auto Reply açık + rıza), `OPENROUTER_API_KEY` sırrını okur, her model çağrısını günlük sınırdan geçirip `ai_requests`'e yazar ve sonucu sadeleştirir (`respondToReview`).

- **Akış:** Analist ∥ Yasal Denetçi (Google içerik politikası: önce kısa özet, şüphede tam metin) → kod: kırmızı çizgiler, dil, risk kapısı → Brif (kod) → Yazar → kod kilitleri (vaat, yankı, kalıp, soru, özür, dil, yasaklı ifade; ihlalde bir kez Onarım) → Kör Denetçi ∥ Karar Verici → Seçim (kod) → Son Kontrol (ciddi sorunda en fazla 2 yeniden yazım) → Karar Denetçisi (düşük effort; itirazda bir kez yeniden karar). Metinsiz 4–5★ hazır yanıt havuzundan gelir. Bütün roller GPT-6 Luna (OpenRouter, normal mod); Karar Denetçisi low, diğerleri high. Yorum başına 6–13 çağrı, 40–60 sn, ~$0,004.
- **Sonuçlar:** `AUTO` (geri alma süresi sonunda yayın), `DRAFT_ONLY` (onay; E10), `HOLD_AND_ALERT` (yayınlanmaz, onaya düşer, acil; E11), `REMOVAL_REQUEST` (yanıt yazılmaz, Google'dan kaldırma talebi önerilir, bildirim otomatik gönderilmez; E12), `BLOCKED` (E13). Risk kodları `R_*` olarak (HEALTH, LEGAL, ORDER_ISSUE, OWNER_INFO…) karar kaydına ve panele yazılır; motorun Türkçe gerekçeleri hat notunda görünür.
- **Bellek:** işletme başına `org_settings.reply_memory` (son 50 yanıt ve iskeletleri): yeni yanıt öncekilere benzemez. Paket önerisiyle taslaklar belleğe yazılmaz (`recordDrafts: false`); otomatik yayın motorda, elle onaylanan AI yanıtı `publishReply` içinde eklenir.
- **Hatalar:** günlük AI sınırı veya sağlayıcı hesabı sorunu (anahtar yok, kredi bitti: 401/402/403) yorumu engellemez; yorum kuyruğa döner ve kuyruk o turda durur. Diğer hatalar B11'dir. Bir yorum kuyruk kilidinden (5 dk) uzun süremez.
- **Test:** `tests/reply-engine.test.mjs` paketin birim testidir (sahte model, API çağrısı yok). Gerçek modelle değerlendirme araçları ve test setleri pakettedir (`eval/`).

## Yorum kuyruğu ve hattı

Gelen her yorum işletmenin kuyruğuna girer ve **eskiden yeniye** işlenir (`lib/reviews/pipeline.ts`): Sırada → Ön kontrol (`processing`) → Yanıt motoru: analiz ve yazım (`analysis`) → Yanıt motoru: denetim ve karar (`quality`) → Yayınlanacak (geri alma süresi) | Tamamlandı | Yanıt üretilmez | İşlem yok. Motor düğümleri hat günlüğüne `engine:<düğüm>` olarak (not, effort, token, maliyet) yazılır. Kullanıcının “Taslak iste” isteği eski yorum sınırını (T06) atlar. “Reddet (yanıtsız bırak)” yorumu yanıtsız arşive alır. Kullanıcı taslağı **reddedebilir** (`POST reviews/:id/reject`, isteğe bağlı geri bildirim; `regenerate: true` ile yeniden kuyruğa alınır). Her AI taslağı, kullanıcı düzenlemesi, ret ve yayın `reviews.draft_history`'ye yazılır (en fazla 15 kayıt). Yayın kaynağı: değiştirilmemiş AI taslağı `ai`, düzenlenmiş `ai_edited`, AI taslağı yoksa `manual`.

- İşletme başı kilit (`organizations.queue_lock_until`, 5 dk) aynı kuyruğun iki kez işlenmesini önler; bir tur yeni yorum almayı 25 sn sonra bırakır.
- İş kaldıysa işleyici kendini `POST /api/customer/queue/kick` ile zincirler (panel açık olmasa da kuyruk biter).
- **Yayın için Cloudflare Cron Trigger gerekir** (ör. `*/1 * * * *`); `worker/index.ts` → `scheduled` yarıda kalan bütün kuyrukları sürdürür.

## Hat çerçevesi (deterministik)

`lib/reviews/policy.ts` içerik kararı vermez; yalnız modelden önceki teknik engelleri (T01–T07: yanıtlanmış, silinmiş, bağlantı, kota, abonelik, eski yorum, arşiv), kriz modunu (B09), zamanlanmış yayının geçerliliğini (yorum düzenlendiyse, yanıtlandıysa veya kriz başladıysa yayın durur ve yorum yeniden işlenir), eşikleri ve panel etiketlerini içerir (`tests/decision-policy.test.mjs`). Eski karar kayıtlarındaki B/D/A kodları geçmişte göründüğü için etiketleriyle kalır.

- **Otomatik yayın:** `pipeline_status = scheduled`, `publish_at` = geri alma süresi (işletme ayarı, 0–60 dk, varsayılan 15). Kullanıcı süre dolmadan iptal edebilir (`reviews/:id/cancel-auto`).
- **Kriz modu (B09):** `policy_crisis_enabled` ile açılır (varsayılan kapalı). Açıkken şubede pencere içinde eşik kadar ≤2★ yorum → `location_crisis`, şubenin otomasyonu durur; sahibi `crisis/end` ile bitirir.
- **Karar kaydı:** `ai_decisions` (append-only; gerekçe kodları, motor skorları — sonuç, risk kodları, yasal denetim, karar denetçisi, onarım, çağrı, maliyet —, pipeline/istem/politika sürümü) ve `ai_decision_events`.
- **Toplu içe aktarım:** demo hesabının ve ilk bağlantının yorumları `imported = 1`.

## AI test laboratuvarı

`/admin/ai-lab`: kuyruktaki yanıt motorunun aynısı, seçilen işletmenin ayarları ve belleğiyle çalışır (`POST ai-lab/run`, SSE: start, progress, result); bellek kalıcı yazılmaz. **Karar hattı** (`app/components/admin/ai-lab-tree.tsx`) metro hattı gibi okunur: yorum → Yasal Denetçi, Analist, kırmızı çizgiler, hazır yanıt, Brif, Yazar, kod kilitleri, Onarım, Kör Denetçi, Karar Verici, Seçim, Son Kontrol, Karar Denetçisi, Bellek → sonuç. Geçilen düğümler dolu durak ve kalın hat, atlananlar yanda soluk durak, henüz çalışmayanlar kesikli hattır; sağda Kod · 0 USD ya da Model · effort · token · süre · maliyet. Düğüme tıklayınca model çağrıları, sistem istemi, kullanıcı girdisi ve ayrıştırılmış çıktı açılır. Son yanıt **Doğru** ya da açıklamalı **Yanlış** olarak `ai_evaluations` tablosuna kaydedilir.

## Güvenlik

- Şifreler PBKDF2-SHA256 (100.000 yineleme, rastgele tuz). Oturum çerezi `qualytiq_admin`: HttpOnly, SameSite=Strict, HTTPS'te Secure; veritabanında yalnız token'ın SHA-256 özeti tutulur, oturumlar iptal edilebilir ve süresi dolar (`admin_session_hours`).
- 15 dakikalık pencerede e-posta ve IP başına başarısız deneme sınırı (`login_max_attempts`). Başarısız girişler denetim kaydına düşer.
- Değiştiren her istekte aynı köken (Origin) ve `x-qualytiq-admin: 1` başlığı zorunludur (CSRF).
- Yetki kontrolü sunucuda, her rota için `permissions.ts` tablosuyla yapılır; arayüz yalnız görünürlük için aynı tabloyu okur.
- SQL sorguları yalnız bağlanmış parametre kullanır; CSV dışa aktarımı formül enjeksiyonuna karşı hücreleri kaçırır.
- IP kuralları girişte ve her yetkili istekte uygulanır: engel listesindeki adres reddedilir; izin listesi doluysa yalnız listedeki adresler girer. Kendi adresinizi engelleyen veya izin listesinin dışında bırakan kural reddedilir. Yerelde IP bilinmediği için izin listesi atlanır.
- Son aktif Owner kaldırılamaz; yönetici kendi rolünü/durumunu değiştiremez; rol değişikliği ve devre dışı bırakma kişinin oturumlarını kapatır.

## Roller

| Rol | Yetki |
| --- | --- |
| Owner | Her şey; yönetici ekleme ve kaldırma |
| Admin | Yönetici yönetimi hariç her şey |
| Finans | Faturalar, iadeler, paket fiyatları, kuponlar, görevler; diğerlerini görüntüler (yöneticiler ve güvenlik hariç) |
| Destek | Talepler, deneme uzatma, AI hakkı, 2FA/oturum işlemleri, KVKK başvuruları, notlar, görevler, sistem olayları |
| Salt okunur | Yalnız görüntüleme (yöneticiler ve güvenlik hariç) |

## Harici servis gerektirenler

E-posta gönderimi (şifre sıfırlama, davet, talep yanıtı, şablon testi, kampanyalar) ve ödeme sağlayıcısına iade iletimi henüz bağlı değildir; bu işlemler kaydedilir ve arayüz bunu açıkça belirtir. Entegrasyon "yeniden dene" işlemi bağlantı durumunu günceller, gerçek platform API'sine istek atmaz.

## Yanıt denetimi

`/admin/reply-audit`: dış yorum veri seti (`review_dataset`; TRSAv1 — 150.000 Trendyol kozmetik yorumu, olumlu/nötr/olumsuz eşit) sırayla partiler halinde (varsayılan 20) **Nova Kozmetik** test mağazasına (etiket `yanit-denetimi`, Pro, `ogrenme-tamam`) gerçek yorum gibi gönderilir; puan veri setindeki etiketten türetilir (olumlu 5★, nötr 3★, olumsuz 2★). Motor normal ayarlarla çalışır: Auto Reply açık, kapsam "kritik olmayan bütün yorumlar", 15 dk geri alma. Test yorumları saatlik otomatik yanıt sınırına sayılmaz. Yönetici her yorumda kararı (otomatik yayınlandı/yayınlanacak, onaya düştü, yanıt üretilmedi) ve yanıtı **Doğru** ya da hata türleri (yayınlanmamalıydı, gereksiz onaya düştü, yanlış engellendi, konuyu kaçırdı, doğal değil, kalıp, ton, uzunluk, yazım, vaat/kusur kabulü, uydurma, diğer) ve notla **Yanlış** olarak işaretler; kayıtlar `review_audits` tablosuna, değerlendirme anındaki karar ve yanıtla birlikte yazılır ve iyileştirme çalışmasının girdisidir. Çift gönderime karşı son parti 10 sn içinde gönderildiyse yenisi reddedilir. Panel açıkken liste 4 sn'de bir yenilenir ve kuyruk ilerletilir. Veri seti yerelde `scratchpad/import-trsa.mjs` benzeri bir betikle tabloya aktarılır.
