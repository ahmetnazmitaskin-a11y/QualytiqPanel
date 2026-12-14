# Qualytiq bot altyapısı

Qualytiq AI ve ileride eklenecek botlar bu klasörde tanımlanır. Tarayıcı ile OpenAI arasında her zaman sunucu (`app/api/assistant/route.ts`) durur; API anahtarı istemciye asla gönderilmez.

```
Tarayıcı (assistant-chat.tsx)
  └─ lib/bots/client.ts      bağlam üretir, /api/assistant'a yollar, dönen eylemleri uygular
       └─ app/api/assistant/route.ts   anahtarı okur, isteği doğrular, botu seçer
            └─ lib/bots/runtime.ts     OpenAI Chat Completions + araç döngüsü + token sayımı
                 ├─ registry.ts        bot kayıt defteri
                 ├─ qualytiq-assistant.ts   panel içi Qualytiq AI: komut, niyet filtreleri, öneriler
                 ├─ support-assistant.ts    yardım merkezi canlı desteği (hesap verisine erişmez)
                 └─ tools.ts           sunucu araçları (veri) + istemci araçları (eylem)
```

## Dosyalar

| Dosya | Görev |
| --- | --- |
| `types.ts` | `BotDefinition`, `ServerTool`, `ClientTool`, `BotUsage` tipleri |
| `registry.ts` | Tüm botların listesi (`BOTS`) ve `getBot()` |
| `qualytiq-assistant.ts` | Kullanıcı temsilcisi botu: komut, model, token sınırları, niyet filtreleri |
| `support-assistant.ts` | Yardım merkezi canlı desteği: yalnız `SUPPORT_TOOLS`, `contextScope: "support"` |
| `tools.ts` | Araçlar. `server` araçları veri döner; `client` araçları tarayıcıda uygulanacak eylemi tarif eder |
| `pages.ts` | Botların açabileceği/buton verebileceği sayfalar ve Türkçe etiketleri (sunucu ve istemci ortak) |
| `runtime.ts` | Yalnız sunucu: OpenAI çağrısı, araç döngüsü, kullanım toplama |
| `client.ts` | Yalnız tarayıcı: bağlam, istek, eylem uygulayıcı, sohbet geçmişi |

## Yapılandırma

`.env.local` (git'e girmez, bkz. `.env.example`):

```
OPENAI_API_KEY=sk-...
QUALYTIQ_ASSISTANT_MODEL=gpt-6-luna
QUALYTIQ_ASSISTANT_SERVICE_TIER=flex
```

Cloudflare'e yayında: `npx wrangler secret put OPENAI_API_KEY`.

## Token tasarrufu

- Sistem komutu kısa ve **sabit ön ekli**; değişken oturum bağlamı en sona eklenir (OpenAI önbelleği ≥1024 tokenlık ortak ön eki ucuzlatır).
- Yalnız son `maxHistory` mesaj gönderilir; araç sonuçları 2.400 karakterle sınırlanır.
- `reasoning_effort: none` + `verbosity: low` + `service_tier: flex` (yarı fiyat; kapasite yoksa standart katmanla tek tekrar). Model veri gerektiren sorularda aracı atlamasın diye `requiresTool` niyet yakalayıcısı ilk turda araç çağrısını zorunlu kılar (akıl yürütme tokeni harcamadan).
- Tam hesap ayrıntısı komuta gömülmez; model gerekirse `get_account_details` çağırır.
- Her yanıtta `usage` döner ve arayüzde mesajın altında gösterilir.

## Yönlendirme butonları ve yetki sınırları

- `suggest_links` yanıtın altına en fazla 3 buton ekler. Hedef bir sayfa anahtarı (`billing_plans`), yol veya `help:<slug>` olabilir; `resolveLinks` geçersiz hedefleri atar. `search_help`, `get_product_facts`, `get_billing_usage` gibi sunucu araçları `links` döndürürse bunlar da otomatik eklenir.
- `runtime.ts > cleanLeaks` modelin metne yazdığı araç adlarını, sayfa anahtarlarını ve bağlantı listelerini temizler.
- Botta isteğe bağlı kancalar: `toolsFor` (mesaj niyetine göre modele gösterilecek araçlar), `guardAction` (istemci eylemini uygulamadan önce denetler; ör. açık "aç/git" yoksa `navigate` butona çevrilir), `linksFor` (niyete göre her zaman eklenecek butonlar), `afterToolsReminder` (metin veya mesaja göre fonksiyon), `contextScope` (`"support"` ise sunucu yalnız ad, sayfa, dil ve tema iletir).
- Qualytiq AI geri alınabilir işleri kendisi yapar (tema, profil, kişisel tercihler, sayfa açma, yorum açma). Kritik işlerde (`CRITICAL_INTENT`: plan değişikliği/iptal, ödeme, şifre/2FA, yetki, yayın, silme, entegrasyon kaldırma) yalnız `search_help` ve `suggest_links` görür; yanıt sabit ret cümlesi + rehberden adımlar + butonlardır.

## Sohbet arşivi ve izinler

- Kullanıcıya yalnız mevcut sohbet gösterilir. Ana sayfadan gelen her soru ve "Yeni sohbet" önceki konuşmayı `archiveConversation` ile `qualytiq:assistant-archive:v1` anahtarına taşır (en fazla 200 kayıt; üretimde sunucu günlüğü).
- İlk sohbetten önce `hasAiChatConsent()` kontrol edilir: AI şeffaflık bildirimi onayı (`consents.aiNotice`) ve yurt dışına aktarım rızası (`consents.transfer`) birlikte gerekir. İzin yokken gelen soru kuyrukta bekler, `grantAiChatConsent()` sonrası gönderilir. Aynı kapı yardım merkezi canlı desteğinde de çalışır.

## Yeni araç eklemek

1. `tools.ts` içinde `ServerTool` (veri okur) veya `ClientTool` (tarayıcıda eylem) tanımlayın. Açıklamayı kısa tutun — her istekte token harcar.
2. `ClientTool` ise `client.ts > executeBotAction` içine uygulayıcısını ekleyin.
3. Aracı ilgili botun `tools` dizisine ekleyin.

Geri alınamaz işlemleri (yanıt yayımlama, silme, ödeme, plan/iptal, şifre, yetki) istemci aracı olarak **eklemeyin**; `suggest_links` ile kullanıcıyı ilgili sayfaya yönlendirin. Destek botuna (`SUPPORT_TOOLS`) hesap verisi okuyan araç eklemeyin.

## Yeni bot eklemek

```ts
// lib/bots/review-writer.ts
export const reviewWriter: BotDefinition = {
  id: "review-writer",
  name: "Yanıt Yazarı",
  description: "Tek bir yoruma marka tonunda yanıt taslağı yazar.",
  model: "gpt-6-luna",
  maxHistory: 4, maxOutputTokens: 600, maxToolRounds: 1,
  reasoningEffort: "none", serviceTier: "flex", verbosity: "low",
  systemPrompt: (context) => `...`,
  tools: [],
  suggestions: [],
};
```

Ardından `registry.ts` içindeki `BOTS` nesnesine ekleyin ve istemcide `sendBotMessage("review-writer", …)` ile çağırın.
