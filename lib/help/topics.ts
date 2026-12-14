import { HELP_ARTICLES, HELP_CATEGORIES, type HelpArticle, type HelpCategory, type HelpCategoryId } from "./articles";

/*
 * Yardım merkezinin ana konuları (2026-12-06). On bir rehber kategorisi yapılacak işe göre altı ana konuda toplanır:
 * ana sayfada her konu bir karttır, kart `/help/konu/<id>` sayfasını açar; orada konunun alt konuları (kategoriler) ve
 * her alt konunun rehberleri listelenir. İçerik `articles.ts`'ten gelir; burada yalnız gruplama vardır (yeni metin yok).
 */

export type HelpTopicTone = "violet" | "teal" | "ocean" | "amber" | "rose" | "slate";

export type HelpTopic = {
  /** Adres parçası: /help/konu/<id> */
  id: string;
  title: string;
  description: string;
  tone: HelpTopicTone;
  categories: HelpCategoryId[];
};

export const HELP_TOPICS: HelpTopic[] = [
  { id: "baslarken", title: "Başlarken", description: "Hesap açma, işletme kurulumu, deneme süresi ve ilk gün.", tone: "violet", categories: ["start"] },
  { id: "platform-baglantilari", title: "Platform bağlantıları", description: "Google ve diğer platformları bağlama, sorun giderme ve kayıtlar.", tone: "teal", categories: ["integrations"] },
  { id: "yorumlar-ve-yanitlar", title: "Yorumlar ve AI yanıtlar", description: "Kuyruk, öncelik, taslaklar, onay, güven puanı ve marka tonu.", tone: "ocean", categories: ["reviews", "ai-replies"] },
  { id: "analiz-ve-icgoruler", title: "Analiz ve içgörüler", description: "Puan, şube ve risk analizleri, raporlar ve Qualytiq AI asistanı.", tone: "amber", categories: ["ai-insights", "analytics", "assistant"] },
  { id: "ekip-ve-guvenlik", title: "Ekip ve güvenlik", description: "Şubeler, roller, davetler, hesap güvenliği ve bildirimler.", tone: "rose", categories: ["team", "account"] },
  { id: "abonelik-ve-veriler", title: "Abonelik ve veriler", description: "Paketler, limitler, iptal ve iade, veri saklama ve izinler.", tone: "slate", categories: ["billing", "data"] },
];

export type HelpSubtopic = HelpCategory & { articles: HelpArticle[] };

export const getHelpTopic = (id: string) => HELP_TOPICS.find((topic) => topic.id === id);

/** Rehberin bağlı olduğu ana konu (her kategori tam olarak bir konudadır). */
export const topicOfCategory = (category: HelpCategoryId) => HELP_TOPICS.find((topic) => topic.categories.includes(category)) ?? HELP_TOPICS[0];

/** Konunun alt konuları, kategori sırasıyla ve her birinin rehberleriyle. */
export function topicSubtopics(topic: HelpTopic): HelpSubtopic[] {
  return topic.categories.map((id) => {
    const category = HELP_CATEGORIES.find((item) => item.id === id) as HelpCategory;
    return { ...category, articles: HELP_ARTICLES.filter((article) => article.category === id) };
  });
}

export const topicArticles = (topic: HelpTopic) => HELP_ARTICLES.filter((article) => topic.categories.includes(article.category));

/** Konudaki toplam okuma süresi (dakika). */
export const topicMinutes = (topic: HelpTopic) => topicArticles(topic).reduce((sum, article) => sum + article.minutes, 0);
