"use client";

import { useState, type FC } from "react";
import CommandPalette, { filterItems, getItemIndex } from "react-cmdk";
import {
  Activity,
  Bell,
  Building2,
  ChartBar,
  CreditCard,
  FileText,
  Globe,
  LayoutDashboard,
  Link as LinkIcon,
  MessageSquareReply,
  MessageSquareText,
  Palette,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  UserRound,
  Users,
} from "lucide-react";
import { workspaceMenus, type WorkspaceMenu } from "@/lib/workspace-navigation";
import type { PageKey, SettingsTab } from "./dashboard-app";

const ReactCommandPalette = ((CommandPalette as unknown as { default?: typeof CommandPalette }).default ?? CommandPalette) as typeof CommandPalette;

type IconFC = FC<{ className?: string }>;

/* Her menü kenar çubuğundaki ikonun lucide karşılığını taşır (kenar çubuğu @animateicons/react/lucide kullanır). */
const MENU_ICONS: Record<WorkspaceMenu["icon"], IconFC> = {
  overview: LayoutDashboard, reviews: MessageSquareText, ai: Sparkles, analytics: ChartBar, reports: FileText,
  branches: Store, team: Users, integration: LinkIcon, billing: CreditCard, settings: Settings, audit: Activity,
};

const commandPages = workspaceMenus.map((menu) => ({
  id: menu.key,
  label: menu.label,
  target: menu.key as PageKey,
  icon: MENU_ICONS[menu.icon] ?? LayoutDashboard,
  keywords: [menu.label, menu.description, ...menu.views.map((view) => view.label)],
}));

/* Kişisel hesap (Hesabım) ile şirket (işletme) ayarları ayrıdır: kişisel öğeler /account/* sayfalarına gider. */
const commandAccount: { id: string; label: string; url: string; icon: IconFC; keywords: string[] }[] = [
  { id: "profile", label: "Profil ayarları", url: "/account", icon: UserRound, keywords: ["hesap", "kişisel", "profil", "hesabım"] },
  { id: "security", label: "Güvenlik", url: "/account/security", icon: ShieldCheck, keywords: ["şifre", "oturum", "2fa", "kişisel güvenlik"] },
  { id: "notifications", label: "Bildirim tercihlerim", url: "/account/notifications", icon: Bell, keywords: ["bildirim", "sessiz saat", "kişisel"] },
];

const commandSettings = [
  { id: "billing", label: "Faturalama ve plan", section: "billing", icon: CreditCard, keywords: ["fatura", "ödeme", "paket"] },
  { id: "business", label: "İşletme profili", section: "business", icon: Building2, keywords: ["şirket", "marka", "işletme"] },
  { id: "tone", label: "Marka tonu", section: "tone", icon: Palette, keywords: ["ton", "dil", "marka"] },
  { id: "responses", label: "Yanıt tercihleri", section: "responses", icon: MessageSquareReply, keywords: ["yanıt", "otomasyon", "taslak"] },
  { id: "ai", label: "AI kuralları", section: "ai", icon: Sparkles, keywords: ["ai", "yapay zeka", "kural", "taslak"] },
  { id: "localization", label: "Dil ve bölge", section: "localization", icon: Globe, keywords: ["dil", "bölge", "saat", "yerel"] },
  { id: "notifications", label: "Ekip bildirimleri", section: "notifications", icon: Bell, keywords: ["bildirim", "uyarı", "e-posta", "ekip"] },
  { id: "security", label: "Şirket güvenlik politikası", section: "security", icon: ShieldCheck, keywords: ["güvenlik", "politika", "şirket", "ekip"] },
] as const satisfies ReadonlyArray<{ id: string; label: string; section: SettingsTab; icon: IconFC; keywords: string[] }>;

export default function WorkspaceCommandPalette({ open, onOpenChange, onNavigate, onNavigateUrl, onSearch, onProfileSection }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (page: PageKey) => void;
  onNavigateUrl: (url: string) => void;
  onSearch: (query: string) => void;
  onProfileSection: (section: SettingsTab) => void;
}) {
  const [search, setSearch] = useState("");
  const commandGroups = [
    {
      heading: "Menüler",
      id: "pages",
      items: commandPages.map((item) => ({ id: item.id, children: item.label, icon: item.icon, keywords: [...item.keywords], closeOnSelect: true, showType: false, onClick: () => onNavigate(item.target) })),
    },
    {
      heading: "Hesabım",
      id: "account",
      items: commandAccount.map((item) => ({ id: `account-${item.id}`, children: item.label, icon: item.icon, keywords: [...item.keywords], closeOnSelect: true, showType: false, onClick: () => onNavigateUrl(item.url) })),
    },
    {
      heading: "Şirket ayarları",
      id: "settings",
      items: commandSettings.map((item) => ({ id: `settings-${item.id}`, children: item.label, icon: item.icon, keywords: [...item.keywords], closeOnSelect: true, showType: false, onClick: () => onProfileSection(item.section) })),
    },
  ];
  const query = search.trim();
  // "Yorumlarda ara" eşleşme olsa da olmasa da her zaman listenin sonunda görünür.
  const searchGroup = { heading: "Yorumlar", id: "search", items: [{ id: "search-reviews", children: `“${query}” ifadesini yorumlarda ara`, icon: Search, keywords: [], closeOnSelect: true, showType: false, onClick: () => onSearch(query) }] };
  const filteredItems = [...filterItems(commandGroups, search), ...(query ? [searchGroup] : [])];
  const changeOpen = (nextOpen: boolean) => {
    onOpenChange(nextOpen);
    if (!nextOpen) setSearch("");
  };

  return (
    <ReactCommandPalette isOpen={open} onChangeOpen={changeOpen} search={search} onChangeSearch={setSearch} page="root" placeholder="Menü, ayar veya yorum ara…" footer={<div className="ql-command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> gezin</span><span><kbd>Enter</kbd> aç</span><span><kbd>Esc</kbd> kapat</span></div>}>
      <ReactCommandPalette.Page id="root">
        {filteredItems.map((list) => <ReactCommandPalette.List key={list.id} heading={list.heading}>{list.items.map(({ id, ...item }) => <ReactCommandPalette.ListItem key={id} index={getItemIndex(filteredItems, id)} {...item} />)}</ReactCommandPalette.List>)}
      </ReactCommandPalette.Page>
    </ReactCommandPalette>
  );
}
