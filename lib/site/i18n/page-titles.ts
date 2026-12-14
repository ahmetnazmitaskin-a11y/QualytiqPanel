import type { SiteLocale } from "./index";

/*
 * Sayfa adlarının dillere göre karşılığı (2026-12-06). Tarayıcı sekmesinde ve arama sonuçlarında görünen başlık, seçili dilde
 * sayfanın adıdır: "Pricing — Qualytiq", "Preise — Qualytiq", "料金 — Qualytiq". İçeriği henüz çevrilmemiş dillerde de ad bu
 * tablodan gelir; Türkçe başlık sayfanın kendi uzun başlığıdır (değişmez). Yeni site sayfası eklenince buraya da eklenir.
 */

export type SitePageKey =
  | "home" | "qualytiq-ai" | "fiyatlandirma" | "ozellikler" | "analiz-ve-raporlar" | "entegrasyonlar" | "guvenlik" | "yanit-standardi"
  | "hakkimizda" | "iletisim" | "sektorler" | "tum-isletmeler" | "sss" | "help" | "legal" | "status" | "giris" | "signup"
  | "forgot-password" | "reset-password";

type Names = Record<Exclude<SiteLocale, "tr">, string>;

export const PAGE_NAMES: Record<SitePageKey, Names> = {
  home: { en: "Review management and Qualytiq AI", de: "Bewertungsmanagement und Qualytiq AI", fr: "Gestion des avis et Qualytiq AI", es: "Gestión de reseñas y Qualytiq AI", it: "Gestione delle recensioni e Qualytiq AI", nl: "Reviewbeheer en Qualytiq AI", ja: "口コミ管理と Qualytiq AI", ko: "리뷰 관리와 Qualytiq AI", ar: "إدارة التقييمات و Qualytiq AI", "pt-BR": "Gestão de avaliações e Qualytiq AI", ru: "Управление отзывами и Qualytiq AI" },
  "qualytiq-ai": { en: "Qualytiq AI: how the reply engine works", de: "Qualytiq AI: So arbeitet die Antwort-Engine", fr: "Qualytiq AI : fonctionnement du moteur de réponses", es: "Qualytiq AI: cómo funciona el motor de respuestas", it: "Qualytiq AI: come funziona il motore di risposta", nl: "Qualytiq AI: zo werkt de antwoordengine", ja: "Qualytiq AI：返信エンジンの仕組み", ko: "Qualytiq AI: 답변 엔진 작동 방식", ar: "Qualytiq AI: كيف يعمل محرك الردود", "pt-BR": "Qualytiq AI: como funciona o motor de respostas", ru: "Qualytiq AI: как работает движок ответов" },
  fiyatlandirma: { en: "Pricing", de: "Preise", fr: "Tarifs", es: "Precios", it: "Prezzi", nl: "Prijzen", ja: "料金", ko: "요금제", ar: "الأسعار", "pt-BR": "Preços", ru: "Цены" },
  ozellikler: { en: "Features", de: "Funktionen", fr: "Fonctionnalités", es: "Funciones", it: "Funzionalità", nl: "Functies", ja: "機能", ko: "기능", ar: "الميزات", "pt-BR": "Recursos", ru: "Возможности" },
  "analiz-ve-raporlar": { en: "Analytics and reports", de: "Analysen und Berichte", fr: "Analyses et rapports", es: "Análisis e informes", it: "Analisi e report", nl: "Analyses en rapporten", ja: "分析とレポート", ko: "분석 및 보고서", ar: "التحليلات والتقارير", "pt-BR": "Análises e relatórios", ru: "Аналитика и отчёты" },
  entegrasyonlar: { en: "Integrations", de: "Integrationen", fr: "Intégrations", es: "Integraciones", it: "Integrazioni", nl: "Integraties", ja: "連携", ko: "통합", ar: "التكاملات", "pt-BR": "Integrações", ru: "Интеграции" },
  guvenlik: { en: "Security and privacy", de: "Sicherheit und Datenschutz", fr: "Sécurité et confidentialité", es: "Seguridad y privacidad", it: "Sicurezza e privacy", nl: "Beveiliging en privacy", ja: "セキュリティとプライバシー", ko: "보안 및 개인정보 보호", ar: "الأمان والخصوصية", "pt-BR": "Segurança e privacidade", ru: "Безопасность и конфиденциальность" },
  "yanit-standardi": { en: "Reply standard", de: "Antwortstandard", fr: "Standard de réponse", es: "Estándar de respuesta", it: "Standard di risposta", nl: "Antwoordstandaard", ja: "返信基準", ko: "답변 기준", ar: "معيار الردود", "pt-BR": "Padrão de resposta", ru: "Стандарт ответов" },
  hakkimizda: { en: "About us", de: "Über uns", fr: "À propos", es: "Sobre nosotros", it: "Chi siamo", nl: "Over ons", ja: "会社概要", ko: "회사 소개", ar: "من نحن", "pt-BR": "Sobre nós", ru: "О нас" },
  iletisim: { en: "Contact", de: "Kontakt", fr: "Contact", es: "Contacto", it: "Contatti", nl: "Contact", ja: "お問い合わせ", ko: "문의하기", ar: "اتصل بنا", "pt-BR": "Contato", ru: "Контакты" },
  sektorler: { en: "Solutions", de: "Lösungen", fr: "Solutions", es: "Soluciones", it: "Soluzioni", nl: "Oplossingen", ja: "ソリューション", ko: "솔루션", ar: "الحلول", "pt-BR": "Soluções", ru: "Решения" },
  "tum-isletmeler": { en: "All business types", de: "Alle Branchen", fr: "Tous les types d’entreprise", es: "Todos los tipos de negocio", it: "Tutti i tipi di attività", nl: "Alle bedrijfstypen", ja: "すべての業種", ko: "모든 업종", ar: "جميع أنواع الأعمال", "pt-BR": "Todos os tipos de negócio", ru: "Все типы бизнеса" },
  sss: { en: "Frequently asked questions", de: "Häufige Fragen", fr: "Questions fréquentes", es: "Preguntas frecuentes", it: "Domande frequenti", nl: "Veelgestelde vragen", ja: "よくある質問", ko: "자주 묻는 질문", ar: "الأسئلة الشائعة", "pt-BR": "Perguntas frequentes", ru: "Частые вопросы" },
  help: { en: "Help center", de: "Hilfe-Center", fr: "Centre d’aide", es: "Centro de ayuda", it: "Centro assistenza", nl: "Helpcentrum", ja: "ヘルプセンター", ko: "고객센터", ar: "مركز المساعدة", "pt-BR": "Central de ajuda", ru: "Справочный центр" },
  legal: { en: "Legal", de: "Rechtliches", fr: "Mentions légales", es: "Textos legales", it: "Note legali", nl: "Juridische informatie", ja: "法的情報", ko: "법적 고지", ar: "النصوص القانونية", "pt-BR": "Textos legais", ru: "Правовая информация" },
  status: { en: "System status", de: "Systemstatus", fr: "État du système", es: "Estado del sistema", it: "Stato del sistema", nl: "Systeemstatus", ja: "システムステータス", ko: "시스템 상태", ar: "حالة النظام", "pt-BR": "Status do sistema", ru: "Статус системы" },
  giris: { en: "Sign in", de: "Anmelden", fr: "Connexion", es: "Iniciar sesión", it: "Accedi", nl: "Inloggen", ja: "ログイン", ko: "로그인", ar: "تسجيل الدخول", "pt-BR": "Entrar", ru: "Вход" },
  signup: { en: "Sign up", de: "Registrieren", fr: "Inscription", es: "Registrarse", it: "Registrati", nl: "Registreren", ja: "新規登録", ko: "회원가입", ar: "إنشاء حساب", "pt-BR": "Cadastre-se", ru: "Регистрация" },
  "forgot-password": { en: "Forgot password", de: "Passwort vergessen", fr: "Mot de passe oublié", es: "Olvidé mi contraseña", it: "Password dimenticata", nl: "Wachtwoord vergeten", ja: "パスワードをお忘れの方", ko: "비밀번호 찾기", ar: "نسيت كلمة المرور", "pt-BR": "Esqueci a senha", ru: "Забыли пароль" },
  "reset-password": { en: "New password", de: "Neues Passwort", fr: "Nouveau mot de passe", es: "Nueva contraseña", it: "Nuova password", nl: "Nieuw wachtwoord", ja: "新しいパスワード", ko: "새 비밀번호", ar: "كلمة مرور جديدة", "pt-BR": "Nova senha", ru: "Новый пароль" },
};

/** Open Graph yerel ayar kodları. */
export const OG_LOCALES: Record<SiteLocale, string> = {
  tr: "tr_TR", en: "en_US", de: "de_DE", fr: "fr_FR", es: "es_ES", it: "it_IT", nl: "nl_NL", ja: "ja_JP", ko: "ko_KR", ar: "ar_AR", "pt-BR": "pt_BR", ru: "ru_RU",
};

/** Seçili dilde sayfa başlığı; Türkçede null (sayfa kendi başlığını kullanır). Ana sayfada marka önce gelir. */
export function localizedPageTitle(key: SitePageKey, locale: SiteLocale) {
  if (locale === "tr") return null;
  const name = PAGE_NAMES[key][locale];
  return key === "home" ? `Qualytiq — ${name}` : `${name} — Qualytiq`;
}
