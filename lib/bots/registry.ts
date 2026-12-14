import { qualytiqAssistant } from "./qualytiq-assistant";
import { supportAssistant } from "./support-assistant";
import type { BotDefinition } from "./types";

/** Tüm botlar burada kaydedilir. Yeni bot: tanımı yaz, bu listeye ekle. */
export const BOTS: Record<string, BotDefinition> = {
  [qualytiqAssistant.id]: qualytiqAssistant,
  [supportAssistant.id]: supportAssistant,
};

export const DEFAULT_BOT_ID = qualytiqAssistant.id;

export function getBot(id: string | undefined) {
  if (id === undefined || id === null || id === "") return BOTS[DEFAULT_BOT_ID];
  return typeof id === "string" && Object.hasOwn(BOTS, id) ? BOTS[id] : null;
}
