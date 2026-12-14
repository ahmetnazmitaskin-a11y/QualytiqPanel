import type { LanguageCode } from "./languages";

export const ACCOUNT_STORAGE_KEY = "qualytiq:account:v2";

export type AccountSession = {
  id: string;
  device: string;
  location: string;
  lastActive: string;
  current: boolean;
  ip?: string;
};

/* Kişisel bildirim kategorileri × kanal (uygulama içi, e-posta, push) — MDS 3.7.6. */
export type AccountNotificationCategory = "reviews" | "ai" | "publishing" | "integration" | "billing" | "team" | "security" | "reports";

export type AccountActivity = {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
};

export type AccountDemoState = {
  version: 1;
  profile: {
    name: string;
    title: string;
    email: string;
    phone: string;
    bio: string;
  };
  preferences: {
    language: LanguageCode;
    timeZone: string;
    weeklyReport: boolean;
    riskAlerts: boolean;
    twoFactor: boolean;
    theme: "light" | "dark";
    dateFormat: "dd.mm.yyyy" | "mm/dd/yyyy" | "yyyy-mm-dd";
    timeFormat: "24" | "12";
  };
  security: {
    passwordChangedAt: string;
    twoFactorMethod: "app" | "sms";
    recoveryCodes: string[] | null;
    loginAlerts: boolean;
    linked: { google: boolean; linkedin: boolean; apple: boolean };
  };
  notifications: {
    channels: Record<AccountNotificationCategory, [boolean, boolean, boolean]>;
    digest: "off" | "daily" | "weekly";
    quietHours: { enabled: boolean; from: string; to: string };
  };
  /** aiNotice: Qualytiq AI sohbetinden önce AI Kullanım ve Şeffaflık Bildirimi onayının zamanı. */
  consents: { marketing: boolean; transfer: boolean; aiNotice: string | null; updatedAt: string | null };
  pendingEmail: string | null;
  sessions: AccountSession[];
  activities: AccountActivity[];
  ownershipTransfer: { email: string; requestedAt: string } | null;
};

type AccountStorage = Pick<Storage, "getItem" | "setItem">;

export function createDefaultAccountState(): AccountDemoState {
  return {
    version: 1,
    // Profil kayıt akışında (signup) doldurulur; varsayılan hesap boştur.
    profile: { name: "", title: "", email: "", phone: "", bio: "" },
    preferences: {
      language: "tr",
      timeZone: "Europe/Istanbul",
      weeklyReport: true,
      riskAlerts: true,
      twoFactor: false,
      theme: "light",
      dateFormat: "dd.mm.yyyy",
      timeFormat: "24",
    },
    security: {
      passwordChangedAt: "",
      twoFactorMethod: "app",
      recoveryCodes: null,
      loginAlerts: true,
      linked: { google: false, linkedin: false, apple: false },
    },
    notifications: {
      channels: {
        reviews: [true, false, false],
        ai: [true, false, false],
        publishing: [true, true, false],
        integration: [true, true, false],
        billing: [true, true, false],
        team: [true, false, false],
        security: [true, true, true],
        reports: [true, true, false],
      },
      digest: "weekly",
      quietHours: { enabled: true, from: "22:00", to: "08:00" },
    },
    consents: { marketing: false, transfer: false, aiNotice: null, updatedAt: null },
    pendingEmail: null,
    sessions: [{ id: "current", device: "Bu cihaz", location: "—", lastActive: "Şimdi aktif", current: true }],
    activities: [],
    ownershipTransfer: null,
  };
}

function resolveStorage(storage?: AccountStorage | null) {
  if (storage !== undefined) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readAccountState(storage?: AccountStorage | null): AccountDemoState {
  const target = resolveStorage(storage);
  if (!target) return createDefaultAccountState();
  try {
    const raw = target.getItem(ACCOUNT_STORAGE_KEY);
    if (!raw) return createDefaultAccountState();
    const parsed = JSON.parse(raw) as Partial<AccountDemoState>;
    if (parsed.version !== 1 || !parsed.profile || !parsed.preferences || !Array.isArray(parsed.sessions) || !Array.isArray(parsed.activities)) return createDefaultAccountState();
    const defaults = createDefaultAccountState();
    return {
      ...defaults,
      ...parsed,
      version: 1,
      profile: { ...defaults.profile, ...parsed.profile },
      preferences: { ...defaults.preferences, ...parsed.preferences },
      security: { ...defaults.security, ...parsed.security, linked: { ...defaults.security.linked, ...parsed.security?.linked } },
      notifications: { ...defaults.notifications, ...parsed.notifications, channels: { ...defaults.notifications.channels, ...parsed.notifications?.channels }, quietHours: { ...defaults.notifications.quietHours, ...parsed.notifications?.quietHours } },
      consents: { ...defaults.consents, ...parsed.consents },
      pendingEmail: parsed.pendingEmail ?? null,
      sessions: parsed.sessions,
      activities: parsed.activities,
      ownershipTransfer: parsed.ownershipTransfer ?? null,
    };
  } catch {
    return createDefaultAccountState();
  }
}

export function writeAccountState(state: AccountDemoState, storage?: AccountStorage | null) {
  const target = resolveStorage(storage);
  try {
    target?.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The UI remains usable even when browser storage is unavailable.
  }
  return state;
}

export function addAccountActivity(state: AccountDemoState, title: string, detail: string, now = new Date()): AccountDemoState {
  const activity: AccountActivity = { id: `activity-${now.getTime().toString(36)}`, title, detail, createdAt: now.toISOString() };
  return { ...state, activities: [activity, ...state.activities].slice(0, 20) };
}
