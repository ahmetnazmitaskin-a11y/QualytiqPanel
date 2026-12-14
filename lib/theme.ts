export const QUALYTIQ_THEME_STORAGE_KEY = "qualytiq-theme";
export const QUALYTIQ_THEME_CHANGE_EVENT = "qualytiq-theme-change";

export type QualytiqTheme = "light" | "dark";

export interface ApplyQualytiqThemeOptions {
  animate?: boolean;
  persist?: boolean;
  onCommit?: (theme: QualytiqTheme) => void;
  /** Dairesel geçişin merkezi; verilmezse son tıklamanın konumu (yoksa sağ üst köşe) kullanılır. */
  origin?: { x: number; y: number };
}

interface ViewTransitionLike {
  finished: Promise<void>;
  ready: Promise<void>;
}

/* Daire tek bir noktadan başlar ve yavaşça büyür: uzun süre + yavaş başlayan eğri (ease-in-out). */
const REVEAL_DURATION_MS = 800;
const REVEAL_EASING = "cubic-bezier(0.65, 0, 0.35, 1)";
let lastPointer: { x: number; y: number; at: number } | null = null;
if (typeof window !== "undefined") {
  // Tema düğmesi bir menünün içinde olabilir; geçişin merkezi son dokunuşun konumudur.
  window.addEventListener("pointerdown", (event) => { lastPointer = { x: event.clientX, y: event.clientY, at: Date.now() }; }, { capture: true, passive: true });
}

function revealOrigin(origin?: { x: number; y: number }) {
  if (origin) return origin;
  if (lastPointer && Date.now() - lastPointer.at < 4000) return lastPointer;
  return { x: window.innerWidth - 48, y: 32 };
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ViewTransitionLike;
};

const DEFAULT_THEME: QualytiqTheme = "light";
const FALLBACK_DURATION_MS = 140;

function isQualytiqTheme(value: string | null | undefined): value is QualytiqTheme {
  return value === "light" || value === "dark";
}

export function getStoredQualytiqTheme(): QualytiqTheme {
  if (typeof window === "undefined") return DEFAULT_THEME;

  try {
    const storedTheme = window.localStorage.getItem(QUALYTIQ_THEME_STORAGE_KEY);
    return isQualytiqTheme(storedTheme) ? storedTheme : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function getDocumentQualytiqTheme(): QualytiqTheme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const currentTheme = document.documentElement.dataset.theme;
  return isQualytiqTheme(currentTheme) ? currentTheme : getStoredQualytiqTheme();
}

function commitQualytiqTheme(theme: QualytiqTheme, persist: boolean, notify = true) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");

  if (persist) {
    try {
      window.localStorage.setItem(QUALYTIQ_THEME_STORAGE_KEY, theme);
      const accountKey = "qualytiq:account:v2";
      const rawAccount = window.localStorage.getItem(accountKey);
      if (rawAccount) {
        const account = JSON.parse(rawAccount) as { version?: number; preferences?: Record<string, unknown> };
        if (account.version === 1 && account.preferences) {
          window.localStorage.setItem(accountKey, JSON.stringify({ ...account, preferences: { ...account.preferences, theme } }));
        }
      }
    } catch {
      // Storage can be unavailable in restricted browsing contexts.
    }
  }

  if (notify) notifyThemeChange(theme);
}

function notifyThemeChange(theme: QualytiqTheme) {
  document.dispatchEvent(
    new CustomEvent<{ theme: QualytiqTheme }>(QUALYTIQ_THEME_CHANGE_EVENT, {
      detail: { theme },
    }),
  );
}

export async function applyQualytiqTheme(
  theme: QualytiqTheme,
  {
    animate = true,
    persist = true,
    onCommit,
    origin,
  }: ApplyQualytiqThemeOptions = {},
): Promise<void> {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const commit = () => {
    commitQualytiqTheme(theme, persist);
    onCommit?.(theme);
  };

  if (!animate || reduceMotion || getDocumentQualytiqTheme() === theme) {
    commit();
    return;
  }

  const transitionDocument = document as ViewTransitionDocument;
  if (typeof transitionDocument.startViewTransition === "function") {
    root.classList.add("ql-theme-transition");
    try {
      const { x, y } = revealOrigin(origin);
      // İlk karede yeni tema görünmesin: daire CSS ile sıfır yarıçaptan başlar (globals.css › ql-theme-transition).
      root.style.setProperty("--ql-reveal-x", `${x}px`);
      root.style.setProperty("--ql-reveal-y", `${y}px`);
      /* Geçiş sırasında yalnız tema özniteliği değişir. Daire (clip-path) ana iş parçacığında çizildiği için React yeniden
         çizimi ve grafiklerin yeniden boyanması geçiş bitene kadar ertelenir; aksi halde daire yarı yolda takılıyordu. */
      const transition = transitionDocument.startViewTransition(() => commitQualytiqTheme(theme, persist, false));
      // Yeni tema düğmeden başlayan bir daireyle bütün ekrana yayılır (açarken de kapatırken de).
      void transition.ready.then(() => {
        const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: REVEAL_DURATION_MS, easing: REVEAL_EASING, fill: "both", pseudoElement: "::view-transition-new(root)" },
        );
      }).catch(() => undefined);
      await transition.finished.catch(() => undefined);
    } finally {
      root.classList.remove("ql-theme-transition");
      notifyThemeChange(theme);
      onCommit?.(theme);
    }
    return;
  }

  root.classList.add("ql-theme-fallback");
  commit();
  await new Promise<void>((resolve) => window.setTimeout(resolve, FALLBACK_DURATION_MS));
  root.classList.remove("ql-theme-fallback");
}

export const QUALYTIQ_THEME_BOOTSTRAP_SCRIPT = `(()=>{const d=document.documentElement;let t="light";try{const s=localStorage.getItem("${QUALYTIQ_THEME_STORAGE_KEY}");if(s==="dark"||s==="light")t=s}catch{}d.dataset.theme=t;d.classList.toggle("dark",t==="dark")})();`;
