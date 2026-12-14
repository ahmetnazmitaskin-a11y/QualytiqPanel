import { BarChart3, BookOpenText, CreditCard, Database, Link2, MessageSquareText, Plug, Rocket, ShieldAlert, ShieldCheck, Sparkles, Users, type SiteIcon } from "../site/icons";
import type { HelpCategoryId } from "@/lib/help/articles";

/** Yardım kategorilerinin (alt konuların) ikonları (sunucu ve istemci bileşenleri ortak kullanır). */
export const CATEGORY_ICONS: Record<HelpCategoryId, SiteIcon> = {
  start: Rocket,
  integrations: Link2,
  reviews: MessageSquareText,
  "ai-replies": Sparkles,
  "ai-insights": ShieldAlert,
  assistant: BookOpenText,
  analytics: BarChart3,
  team: Users,
  billing: CreditCard,
  account: ShieldCheck,
  data: Database,
};

/** Ana konuların ikonları (lib/help/topics.ts › HELP_TOPICS kimlikleri). */
export const TOPIC_ICONS: Record<string, SiteIcon> = {
  baslarken: Rocket,
  "platform-baglantilari": Plug,
  "yorumlar-ve-yanitlar": MessageSquareText,
  "analiz-ve-icgoruler": BarChart3,
  "ekip-ve-guvenlik": ShieldCheck,
  "abonelik-ve-veriler": CreditCard,
};
