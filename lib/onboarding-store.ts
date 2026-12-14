import { readAccountState, writeAccountState } from "./account-store";

/*
 * Kayıt akışında toplanan ek ayrıntılar (profil, hedefler, işletme iletişim bilgileri). Hesap, şifre ve oturum sunucudadır
 * (lib/customer/auth.ts); bu kayıt yalnız ek ayrıntıları bu tarayıcıda tutar ve Qualytiq AI bağlamına beslenir.
 */

export const ONBOARDING_STORAGE_KEY = "qualytiq:onboarding:v1";

export type OnboardingBusiness = {
  name: string;
  legalName: string;
  sector: string;
  description: string;
  website: string;
  logo: string | null;
  phone: string;
  email: string;
  country: string;
  city: string;
  district: string;
  address: string;
  branches: string;
  employees: string;
  taxNumber: string;
  googleProfile: string;
};

export type OnboardingState = {
  version: 1;
  account: { firstName: string; lastName: string; email: string; phone: string; via: string | null };
  profile: { position: string; workType: string; workplace: string; teamSize: string; heardFrom: string; goals: string[] };
  consents: { terms: boolean; marketing: boolean; transfer: boolean; acceptedAt: string; termsVersion: string };
  business: OnboardingBusiness | null;
  invite: string | null;
  completedAt: string;
};

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const browserStorage = (): Storage | null => {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
};

export function readOnboardingState(storage: Storage | null = browserStorage()): OnboardingState | null {
  try {
    const raw = storage?.getItem(ONBOARDING_STORAGE_KEY);
    const value = raw ? JSON.parse(raw) : null;
    return value?.version === 1 ? value as OnboardingState : null;
  } catch {
    return null;
  }
}

/** Kaydı saklar ve kişisel hesap profilini kayıt bilgileriyle eşitler. */
export function completeOnboarding(state: OnboardingState, storage: Storage | null = browserStorage()) {
  try {
    storage?.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify(state));
    const account = readAccountState(storage);
    const name = `${state.account.firstName} ${state.account.lastName}`.trim();
    writeAccountState({
      ...account,
      profile: {
        ...account.profile,
        name: name || account.profile.name,
        email: state.account.email || account.profile.email,
        phone: state.account.phone || account.profile.phone,
        title: state.profile.position || account.profile.title,
      },
      // Kayıtta verilen isteğe bağlı izinler Hesabım > Gizlilik ve veriler'de geri alınabilir.
      consents: { marketing: state.consents.marketing, transfer: state.consents.transfer, aiNotice: account.consents.aiNotice ?? null, updatedAt: state.consents.acceptedAt },
    }, storage);
  } catch {
    // Depolama kapalıysa (gizli pencere vb.) kayıt yine tamamlanır; yalnız demo verisi kalıcı olmaz.
  }
}
