/*
 * /admin iskeleti — yönetim kabuğuyla aynı yerleşim (256 px kenar çubuğu, yapışkan üst çubuk, başlık,
 * metrik şeridi ve tablo paneli). Stiller satır içidir: modül CSS'i gelmeden ilk karede de doğru görünür.
 * Bloklar hafif parıltıyla nabız atar; reduced-motion'da durur.
 */
const css = `
.qa-ad { display: grid; min-height: 100vh; grid-template-columns: 256px minmax(0, 1fr); background: var(--canvas, #f5f5f6); }
.qa-ad-side { display: grid; align-content: start; gap: 10px; padding: 22px 12px; border-right: 1px solid var(--line, #e4e4e7); background: var(--shell-side, var(--surface-subtle, #fafafb)); }
.qa-ad-main { display: grid; align-content: start; min-width: 0; }
.qa-ad-top { display: flex; height: 64px; align-items: center; justify-content: space-between; gap: 12px; padding: 0 clamp(16px, 2.4vw, 40px); border-bottom: 1px solid var(--line, #e4e4e7); background: var(--surface, #fff); }
.qa-ad-content { display: grid; gap: 18px; width: 100%; max-width: var(--dashboard-max-width, 1680px); margin: 0 auto; padding: 24px clamp(16px, 2.4vw, 40px); }
.qa-ad-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.qa-ad-card { display: grid; gap: 12px; border: 1px solid var(--line, #e4e4e7); border-radius: var(--radius-card, 22px); padding: 20px; background: var(--surface, #fff); }
.qa-ad-b { display: block; border-radius: 8px; background: linear-gradient(90deg, rgb(120 120 140 / .12), rgb(120 120 140 / .22), rgb(120 120 140 / .12)); background-size: 200% 100%; animation: qa-ad-shine 1.3s linear infinite; }
@keyframes qa-ad-shine { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) { .qa-ad-b { animation: none; } }
@media (max-width: 1050px) { .qa-ad { grid-template-columns: minmax(0, 1fr); } .qa-ad-side { display: none; } .qa-ad-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;

const block = (width: number | string, height: number, radius?: number) => <span className="qa-ad-b" style={{ width, height, borderRadius: radius }} />;

export function AdminSkeleton() {
  return (
    <div className="qa-ad" role="status" aria-live="polite" aria-label="Yönetim paneli yükleniyor">
      <style>{css}</style>
      <div className="qa-ad-side" aria-hidden="true">
        <span style={{ display: "flex", alignItems: "center", gap: 10, paddingBottom: 12 }}>{block(132, 28, 8)}{block(58, 20, 999)}</span>
        {Array.from({ length: 12 }, (_, index) => <span key={index} style={{ display: "flex", alignItems: "center", gap: 12, height: 36, paddingInline: 12 }}>{block(18, 18, 6)}{block(index % 4 === 0 ? 120 : 96, 12, 6)}</span>)}
      </div>
      <div className="qa-ad-main" aria-hidden="true">
        <div className="qa-ad-top">{block("min(420px, 50%)", 44, 12)}{block(180, 40, 12)}</div>
        <div className="qa-ad-content">
          <span style={{ display: "grid", gap: 10 }}>{block(220, 26)}{block("min(480px, 80%)", 14)}</span>
          <div className="qa-ad-stats">{Array.from({ length: 4 }, (_, index) => <div className="qa-ad-card" key={index}>{block("50%", 12)}{block("35%", 22)}</div>)}</div>
          <div className="qa-ad-card">
            {block(180, 16)}
            {Array.from({ length: 6 }, (_, row) => <span key={row} style={{ display: "flex", alignItems: "center", gap: 16, paddingTop: 10 }}>{block("30%", 12)}{block("20%", 12)}{block("15%", 12)}</span>)}
          </div>
        </div>
      </div>
    </div>
  );
}
