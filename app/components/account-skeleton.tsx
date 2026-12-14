/*
 * Hesabım iskeleti — sayfanın kendisiyle aynı yerleşim (çerçeve üst bar, kenar menüsü, bölüm başlığı, bölüm
 * kartları). Stilleri satır içidir: sayfa CSS'i uygulanmadan önceki ilk karede de doğru görünür, stilsiz HTML
 * görünmez. Bloklar hafif bir parıltıyla nabız atar; reduced-motion'da durur.
 */
const css = `
.qa-sk { position: fixed; inset: 0; z-index: 300; display: flex; flex-direction: column; background: var(--shell-frame, #121230); }
html[data-theme="dark"] .qa-sk { background: #000; }
.qa-sk-bar { display: flex; height: 64px; flex: none; align-items: center; justify-content: space-between; padding: 0 20px 0 18px; }
.qa-sk-win { display: grid; flex: 1; grid-template-columns: 256px minmax(0, 1fr); margin: 0 8px 8px; overflow: hidden; border-radius: 20px; background: var(--canvas, #f5f5f6); }
html[data-theme="dark"] .qa-sk-win { background: #121212; }
.qa-sk-side { display: grid; align-content: start; gap: 10px; padding: 20px 12px; background: var(--shell-side, #e9e9f3); }
html[data-theme="dark"] .qa-sk-side { background: #1e1e1e; }
.qa-sk-main { display: grid; align-content: start; gap: 16px; padding: clamp(22px, 2.4vw, 40px); }
.qa-sk-card { display: grid; gap: 12px; width: min(100%, 1320px); margin-inline: auto; border: 1px solid var(--line, #e4e4e7); border-radius: 22px; padding: 24px; background: var(--paper, #fff); }
html[data-theme="dark"] .qa-sk-card { border-color: #2e2e2e; background: #1c1c1c; }
.qa-sk-intro { display: flex; width: min(100%, 1320px); margin-inline: auto; align-items: center; gap: 14px; padding: 4px 2px 0; }
.qa-sk-b { display: block; border-radius: 10px; background: linear-gradient(90deg, rgb(120 120 140 / .14), rgb(120 120 140 / .24), rgb(120 120 140 / .14)); background-size: 200% 100%; animation: qa-sk-shine 1.3s linear infinite; }
.qa-sk-bar .qa-sk-b { background: linear-gradient(90deg, rgb(255 255 255 / .16), rgb(255 255 255 / .3), rgb(255 255 255 / .16)); background-size: 200% 100%; }
@keyframes qa-sk-shine { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .qa-sk-b { animation: none; } }
@media (max-width: 1050px) { .qa-sk-win { grid-template-columns: minmax(0, 1fr); } .qa-sk-side { display: none; } }
@media (max-width: 760px) { .qa-sk-win { margin: 0; border-radius: 16px 16px 0 0; } }
`;

const block = (width: number | string, height: number, radius?: number) => <span className="qa-sk-b" style={{ width, height, borderRadius: radius }} />;

export function AccountSkeleton() {
  return (
    <div className="qa-sk" role="status" aria-live="polite" aria-label="Hesabım yükleniyor">
      <style>{css}</style>
      <div className="qa-sk-bar" aria-hidden="true">{block(124, 26, 8)}{block(180, 40, 12)}</div>
      <div className="qa-sk-win" aria-hidden="true">
        <div className="qa-sk-side">
          {block(64, 12, 6)}
          {Array.from({ length: 9 }, (_, index) => <span key={index} style={{ display: "flex", alignItems: "center", gap: 10, height: 34 }}>{block(28, 28, 9)}{block(index % 3 === 0 ? 120 : 96, 12, 6)}</span>)}
        </div>
        <div className="qa-sk-main">
          <div className="qa-sk-intro">{block(180, 26)}</div>
          {[3, 2].map((rows, card) => (
            <div className="qa-sk-card" key={card}>
              <span style={{ display: "flex", alignItems: "center", gap: 12 }}>{block(40, 40, 12)}<span style={{ display: "grid", gap: 8, flex: 1 }}>{block(160, 16)}{block("60%", 12)}</span></span>
              {Array.from({ length: rows }, (_, row) => <span key={row} style={{ display: "flex", alignItems: "center", gap: 12, paddingTop: 10 }}>{block(34, 34, 10)}<span style={{ display: "grid", gap: 6, flex: 1 }}>{block("35%", 12)}{block("55%", 10)}</span>{block(96, 40, 12)}</span>)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
