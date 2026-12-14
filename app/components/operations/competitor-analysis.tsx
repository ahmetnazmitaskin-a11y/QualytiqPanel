"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ExternalLink, MapPin, Plus, Search, Star, Swords, Trash2, Trophy, Clock3 } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useSubscription } from "@/lib/customer/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandLogo } from "@/components/ui/brand-logo";
import { demoReviews } from "@/lib/demo/workspace-demo";
import { platformStats } from "@/lib/demo/operations-demo";
import { acceptCompetitorTerms, addCompetitorPlace, removeCompetitorPlace, searchCompetitorPlaces, suggestCompetitorPlaces, useLiveData } from "@/lib/live-data";
import {
  ADD_WINDOW_DAYS, CONSENT_VERSION, INSIGHT_EVERY_DAYS, INSIGHT_MIN_COMPETITORS, hasCompetitorConsent, METRICS, SEARCH_DAILY_LIMIT, competitorLimit, weeklyAdds, competitorMetrics, competitorUnlimited, nextRefreshAt, readCompetitorInsight, readCompetitors, velocityReadyOn,
  type Competitor, type CompetitorInsight, type MetricKey, type Metrics, type PlaceResult,
} from "@/lib/competitors";
import { Dialog } from "@/components/ui/dialog";
import { UnifiedSelect } from "@/components/ui/controls";
import { usePlanAccess } from "@/lib/plan-access";
import { Chip, EmptyState, Page, Panel, Reveal, StatStrip, type StatItem } from "../workspace-kit";
import { PeriodActions, SectionHeader } from "./shared";
import styles from "./competitor-analysis.module.css";

/*
 * Rakip İtibar Analizi (Analizler › Rakip analizi; Growth 5, Pro 10, Enterprise sınırsız). Tek kaynak Google Places.
 * En hızlı yol: pencere açılınca yakındaki aynı türden işletmeler önerilir ya da şehrinizde adla aranır; değerler haftada
 *   bir kendiliğinden yenilenir ve üstte sonraki güncellemeye kalan gün yazar. Arama sonuçlarında yalnız ad ve adres
 *   gösterilir (Google hakkı 5 kat uzar); puan ve yorum sayısı rakip eklenince gelir.
 * Ekran sade ve site diliyle: üç ölçü (sıra, puan farkı, yorum farkı), tek "Rakipler" listesi (siz + rakipler,
 *   en iyi değer işaretli; Google bağlantısı ve kaldırma), haftalık AI önerileri. Rakip ekleme ortak pencerede.
 * Yanıt oranı ve şikâyet konuları Google tarafından sağlanmadığı için karşılaştırılmaz (kaynak notunda yazar).
 */

const DAY = 86_400_000;
const formatDate = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
const formatDistance = (meters: number) => (meters < 1000 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${(meters / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} km`);
const formatNumber = (value: number, decimals: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

type Row = { id: string; name: string; you: boolean; metrics: Metrics; competitor?: Competitor };

/** Sizin Google değerleriniz: bağlı Google İşletme Profili yorumlarından canlı. */
function ownMetrics(): Metrics {
  const google = platformStats.find((item) => item.name === "Google");
  // Dönem sınırı modül yüklenirken değil, çağrıldığında hesaplanır.
  const since = Date.now() - 30 * DAY;
  const recent = demoReviews.filter((review) => review.platform === "Google" && review.reviewAt && Date.parse(review.reviewAt) >= since).length;
  return { rating: google?.volume ? google.score : null, count: google?.volume ?? null, velocity: google?.volume ? recent : null, updated: null };
}

export default function CompetitorAnalysis() {
  const live = useLiveData();
  const settings = live.settings ?? {};
  const competitors = readCompetitors(settings);
  const insight = readCompetitorInsight(settings);
  const [adding, setAdding] = useState(false);
  const { plan } = usePlanAccess();
  const limit = competitorLimit(plan);
  const unlimited = competitorUnlimited(plan);
  const countLabel = unlimited ? `${competitors.length} rakip` : `${competitors.length}/${limit} rakip`;
  const nextAt = nextRefreshAt(settings);
  const email = useSubscription().user?.email ?? null;
  // Haftalık ekleme hakkı paket sınırı kadar: ekle-çıkar Google'a ücretli istek olduğu için sınırlı.
  const adds = weeklyAdds(settings, plan);
  const addsLabel = adds.remaining ? `bu hafta ${adds.remaining} ekleme hakkı` : `ekleme hakkı ${adds.resetsAt ? formatDate(adds.resetsAt) : "gelecek hafta"} yenilenir`;
  const rows: Row[] = [
    { id: "you", name: "Siz", you: true, metrics: ownMetrics() },
    ...competitors.map((competitor) => ({ id: competitor.placeId, name: competitor.name, you: false, metrics: competitorMetrics(competitor), competitor })),
  ];
  // Yer doluysa ya da haftalık hak bittiyse pencere (arama + öneri) hiç açılmaz; neden düğmenin üzerinde yazar, ayrıntı ipucunda.
  const slotsFull = competitors.length >= limit;
  const weeklyOut = !slotsFull && adds.remaining === 0;
  const full = slotsFull || weeklyOut;
  const addLabel = slotsFull ? "Rakip sınırı doldu" : weeklyOut ? "Haftalık sınır doldu" : "Rakip ekle";
  const addTitle = slotsFull ? (unlimited ? "Rakip sınırına ulaştınız; destekle iletişime geçin" : `Paketiniz en fazla ${limit} rakibe izin veriyor; yeni rakip için önce birini kaldırın`)
    : weeklyOut ? `Bu haftaki ${limit} ekleme hakkınızı kullandınız; ${addsLabel}` : undefined;
  const addButton = <Button type="button" onClick={() => setAdding(true)} disabled={full} title={addTitle}>{full ? null : <Plus size={16} aria-hidden="true" />}{addLabel}</Button>;
  const dialog = (
    <Dialog open={adding} onClose={() => setAdding(false)} size="wide" icon={<Search size={20} />} title="Rakip ekle" description={`Şehrinizde arayın ya da yakındaki önerilerden ekleyin · ${countLabel} · ${addsLabel}`}>
      <PlaceSearch existing={competitors.map((item) => item.placeId)} full={full} onAdded={() => setAdding(false)} />
    </Dialog>
  );

  // Açık paketlerde (kilitli paketler PlanLockedPage görür) sayfa, kullanıcı sınırları okuyup koşulları onaylamadan açılmaz.
  if (!email) return <Page><SectionHeader menu="analytics" view="competitors" /></Page>;
  if (!hasCompetitorConsent(settings, email)) return <ConsentGate limit={limit} unlimited={unlimited} />;

  if (!competitors.length) {
    return (
      <Page>
        <SectionHeader menu="analytics" view="competitors" />
        <Reveal index={0}>
          <Panel id="competitor-start">
            <EmptyState icon={<Swords size={22} />} title="İlk rakibinizi ekleyin" description="Yakınınızdaki önerilerden seçin ya da şehrinizde adla arayın. Puanı ve yorum sayısı haftada bir kendiliğinden yenilenir; yapay zekâ önerileri en az 3 rakiple haftada bir hazırlanır." action={addButton} />
          </Panel>
        </Reveal>
        <SourceNote />
        {dialog}
      </Page>
    );
  }

  return (
    <Page>
      <SectionHeader
        menu="analytics"
        view="competitors"
        actions={<>
          {nextAt ? <RefreshCountdown at={nextAt} /> : null}
          <PeriodActions exportName="rakip-analizi" rows={rows.map((row) => ({ isletme: row.name, google_puani: row.metrics.rating ?? "", toplam_yorum: row.metrics.count ?? "", yeni_yorum_30_gun: row.metrics.velocity ?? "", kaynak: "Google Haritalar" }))} />
          {addButton}
        </>}
      />
      <Summary rows={rows} />
      <Reveal index={3}>
        <Panel id="competitor-list" title="Rakipler" description={`Google Haritalar değerleri · ${countLabel} · en iyi değer işaretlidir`}>
          <CompetitorList rows={rows} />
        </Panel>
      </Reveal>
      <Reveal index={4}><Recommendations insight={insight} count={competitors.length} /></Reveal>
      <SourceNote />
      {dialog}
    </Page>
  );
}

/** Üstte: sonraki haftalık güncellemeye kalan süre (elle güncelleme yok; Google hakkı haftada bir harcanır). */
/* ---------------------------------------------------------------- Giriş onayı */

const CONSENTS = [
  "Rakip bilgilerinin Google Haritalar'daki herkese açık verilerden geldiğini; puan, yorum sayısı ve yorumların doğruluğunun ve güncelliğinin Google'a bağlı olduğunu, Qualytiq'in bunları garanti etmediğini biliyorum.",
  "Bu bilgileri yalnız işletmemin kendi değerlendirmesi için kullanacağım; rakipleri kötülemek, yanıltıcı karşılaştırmalı reklam yapmak ya da rakip yorumcularına ulaşmak için kullanmayacağım.",
  "Rakip yorumlarındaki kişisel verileri (yorumcu adı gibi) kopyalayıp başka yerde saklamayacağım ve paylaşmayacağım; yapay zekâ önerilerinin yalnız özet ve tavsiye niteliğinde olduğunu biliyorum.",
];

/**
 * Sayfaya ilk girişte gösterilen bilgi + onay kartı: renkli kartlarda paketin sınırları, altında üç zorunlu onay.
 * Onay kullanıcı başına ve sürümlü olarak sunucuda saklanır (CONSENT_VERSION); koşullar değişince yeniden sorulur.
 */
function ConsentGate({ limit, unlimited }: { limit: number; unlimited: boolean }) {
  const [checked, setChecked] = useState<boolean[]>(() => CONSENTS.map(() => false));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = checked.every(Boolean);
  const facts: { value: string; label: string; text: string }[] = [
    { value: unlimited ? "Sınırsız" : `${limit} rakip`, label: "Paketinizde", text: "Growth'ta 5, Pro'da 10 rakip; Enterprise'ta sınır yok. Paket düşerse en son eklenen fazlalar kaldırılır." },
    { value: unlimited ? "Sınırsız" : `Haftada ${limit}`, label: "Rakip ekleme", text: `Ekleme hakkı ${ADD_WINDOW_DAYS} günde yenilenir. Rakip silmek hakkı geri vermez.` },
    { value: `Günde ${SEARCH_DAILY_LIMIT}`, label: "Yeni arama", text: "Yalnız işletmenizin ve şubelerinizin şehirlerinde aranır. Aynı arama 24 saat hak harcamadan tekrar açılır." },
    { value: "Haftada 1", label: "Güncelleme", text: "Puan, yorum sayısı ve son yorumlar kendiliğinden yenilenir; geçmiş 12 hafta saklanır. 30 gün giriş yapılmazsa durur." },
    { value: `En az ${INSIGHT_MIN_COMPETITORS} rakip`, label: "Yapay zekâ önerisi", text: "Öneriler haftada bir hazırlanır. Rakip ekleyip çıkarmak yeni öneri üretmez." },
    { value: "Google Haritalar", label: "Kaynak", text: "Yalnız herkese açık bilgiler kullanılır. Yanıt oranı ve şikâyet konuları Google'da olmadığı için karşılaştırılmaz." },
  ];
  async function accept() {
    setBusy(true); setError("");
    try { await acceptCompetitorTerms(CONSENT_VERSION); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Onay kaydedilemedi. Tekrar deneyin."); setBusy(false); }
  }
  return (
    <Page>
      <SectionHeader menu="analytics" view="competitors" />
      <Reveal index={0}>
        {/* Site dilinde ortalanmış adım kartı (2026-12-11 · 6): ikon karosu, başlık, üç numaralı adım. */}
        <section className={styles.gate} aria-labelledby="competitor-gate-title">
          <span className={styles.gateIcon} aria-hidden="true"><Swords size={22} /></span>
          <h2 id="competitor-gate-title">Rakiplerinizi tek yerden izleyin</h2>
          <p className={styles.gateLead}>Sınırları okuyun ve koşulları bir kez onaylayın. Ardından yakınınızdaki işletmeleri ekleyip puan ve yorumlarını karşılaştırın.</p>
          <ol className={styles.gateCard}>
            <li className={styles.gateStep}>
              <span className={styles.gateNum} aria-hidden="true">1</span>
              <div className={styles.gateBody}>
                <h3>Paketinizin sınırları</h3>
                <dl className={styles.gateFacts}>
                  {facts.map(({ value, label, text }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd><strong>{value}</strong><small>{text}</small></dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
            <li className={styles.gateStep}>
              <span className={styles.gateNum} aria-hidden="true">2</span>
              <div className={styles.gateBody}>
                <h3>Koşulları onaylayın</h3>
                <fieldset className={styles.gateConsents}>
                  <legend className="sr-only">Onaylar</legend>
                  {CONSENTS.map((item, index) => (
                    <label key={index} className={styles.consent}>
                      <Checkbox checked={checked[index]} onCheckedChange={(value) => setChecked((current) => current.map((entry, i) => (i === index ? value === true : entry)))} />
                      <span>{item}</span>
                    </label>
                  ))}
                </fieldset>
              </div>
            </li>
            <li className={styles.gateStep}>
              <span className={styles.gateNum} aria-hidden="true">3</span>
              <div className={styles.gateBody}>
                <h3>Rakip eklemeye başlayın</h3>
                <p>Onay hesabınıza bir kez kaydedilir. Ayrıntılar: <a href="/legal/kullanim-kosullari" target="_blank" rel="noreferrer">Kullanım koşulları</a> · <a href="/legal/kabul-edilebilir-kullanim" target="_blank" rel="noreferrer">Kabul edilebilir kullanım</a> · <a href="/help/rakip-analizi" target="_blank" rel="noreferrer">Yardım</a></p>
                {error ? <p className={styles.consentError} role="alert">{error}</p> : null}
                <Button type="button" className={styles.gateAction} disabled={!ready || busy} onClick={() => void accept()}>{busy ? "Kaydediliyor…" : "Onaylıyorum, devam et"}</Button>
              </div>
            </li>
          </ol>
        </section>
      </Reveal>
    </Page>
  );
}

function RefreshCountdown({ at }: { at: string }) {
  const days = Math.ceil((Date.parse(at) - Date.now()) / DAY);
  const label = days <= 0 ? "Güncelleme bugün" : days === 1 ? "Sonraki güncellemeye 1 gün" : `Sonraki güncellemeye ${days} gün`;
  return <span className={styles.countdown} title={`Puan ve yorum sayıları haftada bir yenilenir · ${formatDate(at)}`}><Chip tone="neutral" dot>{label}</Chip></span>;
}

/* ---------------------------------------------------------------- Özet: üç ölçü */

function Summary({ rows }: { rows: Row[] }) {
  const you = rows[0].metrics;
  const others = rows.slice(1);
  const rated = rows.filter((row) => row.metrics.rating !== null).toSorted((a, b) => b.metrics.rating! - a.metrics.rating!);
  const rank = you.rating !== null ? rated.findIndex((row) => row.you) + 1 : 0;
  const average = (key: MetricKey) => {
    const values = others.map((row) => row.metrics[key]).filter((value): value is number => typeof value === "number");
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  const ratingAvg = average("rating");
  const countAvg = average("count");
  const items: StatItem[] = [
    { label: "Google puanında sıranız", value: rank, suffix: rank ? ` / ${rated.length}` : "", detail: rank ? (rank === 1 ? "Rakipleriniz arasında öndesiniz" : `${rated[0].name} önde`) : "Google İşletme Profilinizi bağlayın", tone: "violet" },
    { label: "Puan farkı", value: you.rating !== null && ratingAvg !== null ? Math.abs(Math.round((you.rating - ratingAvg) * 10) / 10) : 0, decimals: 1, detail: you.rating === null || ratingAvg === null ? "Değerler oluştukça görünür" : you.rating >= ratingAvg ? "Rakip ortalamasının üstünde" : "Rakip ortalamasının altında", tone: "teal" },
    { label: "Yorum sayısı farkı", value: you.count !== null && countAvg ? Math.abs(Math.round(((you.count - countAvg) / countAvg) * 100)) : 0, prefix: "%", detail: you.count === null || !countAvg ? "Değerler oluştukça görünür" : you.count >= countAvg ? "Rakiplerden daha fazla yorum" : "Rakiplerden daha az yorum", tone: "amber" },
  ];
  return <StatStrip items={items} label="Rakip özeti" />;
}

/* ---------------------------------------------------------------- AI önerileri */

const impactTone = { Yüksek: "brand", Orta: "info", Düşük: "neutral" } as const;

function Recommendations({ insight, count }: { insight: CompetitorInsight | null; count: number }) {
  if (!insight) {
    const missing = INSIGHT_MIN_COMPETITORS - count;
    return (
      <Panel id="competitor-ai" title="Yapay zekâ önerileri" description="Rakip farklarınıza ve rakiplerin son Google yorumlarına göre haftada bir hazırlanır.">
        <p className={styles.pending} role="status"><Clock3 size={16} aria-hidden="true" />{missing > 0 ? `Öneriler en az ${INSIGHT_MIN_COMPETITORS} rakiple hazırlanır · ${missing} rakip daha ekleyin (${count}/${INSIGHT_MIN_COMPETITORS}).` : "İlk öneriler hazırlanıyor; birkaç dakika içinde burada görünür."}</p>
      </Panel>
    );
  }
  const next = new Date(Date.parse(insight.generatedAt) + INSIGHT_EVERY_DAYS * DAY).toISOString();
  return (
    <Panel id="competitor-ai" title="Yapay zekâ önerileri" description={insight.headline} action={<span className={styles.stampRow}>{insight.demo ? <Chip tone="warning">Demo</Chip> : null}<span className={styles.stamp}>Haftalık · {formatDate(insight.generatedAt)} · sonraki {formatDate(next)}</span></span>}>
      <ol className={styles.recommendations}>
        {insight.recommendations.map((item, index) => (
          <li key={`${index}-${item.title}`}>
            <span className={styles.recIndex} aria-hidden="true">{index + 1}</span>
            <div>
              <div className={styles.recHead}><strong>{item.title}</strong><Chip tone={impactTone[item.impact]}>{item.impact} etki</Chip></div>
              <p>{item.action}</p>
              <small>{item.reason}</small>
            </div>
          </li>
        ))}
      </ol>
      {insight.signals.length ? (
        <div className={styles.signals}>
          <h3>Rakiplerin son Google yorumlarında</h3>
          <ul>{insight.signals.map((item, index) => <li key={`${index}-${item.competitor}`}><b>{item.competitor}</b>{item.signal}</li>)}</ul>
        </div>
      ) : null}
    </Panel>
  );
}

/* ---------------------------------------------------------------- Rakip listesi */

function CompetitorList({ rows }: { rows: Row[] }) {
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const best = Object.fromEntries(METRICS.map((metric) => {
    const values = rows.map((row) => row.metrics[metric.key]).filter((value): value is number => typeof value === "number");
    // En iyi değer yalnız en az iki işletmenin değeri biliniyorsa işaretlenir.
    return [metric.key, values.length > 1 ? Math.max(...values) : null];
  })) as Record<MetricKey, number | null>;

  const remove = async (placeId: string) => {
    setBusy(true);
    setError("");
    try {
      await removeCompetitorPlace(placeId);
      setRemoving(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Kaldırılamadı.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <ul className={styles.list} aria-label="Siz ve rakipleriniz">
        {rows.map((row) => (
          <li key={row.id} className={styles.row} data-you={row.you || undefined}>
            <span className={styles.avatar} aria-hidden="true">{row.you ? <Star size={16} /> : row.name.slice(0, 1).toLocaleUpperCase("tr-TR")}</span>
            <span className={styles.name}>
              <strong>{row.name}{row.competitor?.demo ? <Chip tone="warning">Demo</Chip> : null}</strong>
              <small>
                {row.you ? (row.metrics.rating !== null ? "Bağlı Google İşletme Profiliniz" : "Google İşletme Profili bağlı değil")
                  : row.competitor?.error ? <span className={styles.rowError}>{row.competitor.error}</span>
                  : `${row.competitor?.address ? `${row.competitor.address} · ` : ""}güncelleme ${row.metrics.updated ? formatDate(row.metrics.updated) : "—"}`}
              </small>
            </span>
            <dl className={styles.metrics}>
              {METRICS.map((metric) => {
                const value = row.metrics[metric.key];
                const isBest = value !== null && best[metric.key] !== null && value === best[metric.key];
                const readyOn = !row.you && metric.key === "velocity" && value === null && row.competitor ? velocityReadyOn(row.competitor) : null;
                return (
                  <div key={metric.key} data-best={isBest || undefined} title={metric.hint}>
                    <dt>{metric.label}</dt>
                    <dd>{value !== null ? <>{metric.key === "rating" ? <Star size={12} aria-hidden="true" /> : null}{formatNumber(value, metric.decimals)}{isBest ? <Trophy size={12} aria-label="En iyi" /> : null}</> : <span className={styles.missing} title={readyOn ? `${formatDate(readyOn)}'de oluşur` : undefined}>—</span>}</dd>
                  </div>
                );
              })}
            </dl>
            <span className={styles.actions}>
              {row.competitor ? (
                removing === row.id ? (
                  <>
                    <Button type="button" variant="ghost" onClick={() => setRemoving(null)}>Vazgeç</Button>
                    <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove(row.id)}>{busy ? "Kaldırılıyor…" : "Kaldır"}</Button>
                  </>
                ) : (
                  <>
                    {row.competitor.mapsUrl ? <Button asChild variant="ghost" size="icon"><a href={row.competitor.mapsUrl} target="_blank" rel="noreferrer noopener" aria-label={`${row.name} Google Haritalar'da (yeni sekme)`}><ExternalLink size={16} /></a></Button> : null}
                    <Button type="button" variant="ghost" size="icon" onClick={() => setRemoving(row.id)} aria-label={`${row.name} rakibini kaldır`}><Trash2 size={16} /></Button>
                  </>
                )
              ) : <Chip tone="info">Siz</Chip>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function SourceNote() {
  return (
    <p className={styles.sourceNote}>
      <span className={styles.google}><BrandLogo brand="google" size={14} />Google Haritalar verisi</span>
      Puan ve yorum sayısı Google Places API&apos;den haftada bir kez alınır; kayıtlar 12 hafta saklanır ve yeni yorum hızı bu kayıtların farkından hesaplanır.
      Yanıt oranı ve şikâyet konuları Google tarafından sağlanmadığı için karşılaştırılmaz; rakiplerin son yorumları yalnız öneriler için okunur ve saklanmaz.
    </p>
  );
}

/* ---------------------------------------------------------------- Google'da arama */

function PlaceSearch({ existing, full, onAdded }: { existing: readonly string[]; full: boolean; onAdded?: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Pencere açılınca merkez adresinize göre yakındaki aynı türden işletmeler önerilir (Şirket ayarları › İşletme profili).
  const [suggestions, setSuggestions] = useState<{ results: PlaceResult[]; origin: string; keyword: string; cities: string[]; remaining: number; missing?: "address" } | null>(null);
  const [city, setCity] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [cached, setCached] = useState(false);
  const cities = suggestions?.cities ?? [];
  const [suggestError, setSuggestError] = useState("");

  useEffect(() => {
    let alive = true;
    suggestCompetitorPlaces()
      .then((value) => { if (!alive) return; setSuggestions(value); setRemaining(value.remaining); setCity((current) => current || value.cities[0] || ""); })
      .catch((failure) => { if (alive) setSuggestError(failure instanceof Error ? failure.message : "Öneriler alınamadı."); });
    return () => { alive = false; };
  }, []);

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (query.trim().length < 2) return setError("İşletme adını yazın (ör. “Moda Kahve”).");
    setSearching(true);
    setError("");
    try {
      const found = await searchCompetitorPlaces(query.trim(), city || undefined);
      setResults(found.results);
      setRemaining(found.remaining);
      setCached(found.cached);
    } catch (failure) {
      setResults(null);
      setError(failure instanceof Error ? failure.message : "Arama yapılamadı.");
    } finally {
      setSearching(false);
    }
  };

  const add = async (placeId: string) => {
    setAddingId(placeId);
    setError("");
    try {
      await addCompetitorPlace(placeId);
      setResults(null);
      setQuery("");
      onAdded?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Eklenemedi.");
    } finally {
      setAddingId(null);
    }
  };

  const list = (places: PlaceResult[], label: string) => (
    <ul className={styles.results} aria-label={label}>
      {places.map((place) => {
        const added = existing.includes(place.placeId);
        return (
          <li key={place.placeId}>
            <span className={styles.resultText}>
              <strong>{place.name}{place.demo ? <Chip tone="warning">Demo</Chip> : null}</strong>
              <small>{place.distance !== undefined ? `${formatDistance(place.distance)} · ` : ""}{place.address}</small>
            </span>
            {place.count !== null ? <span className={styles.resultMeta}>{place.rating !== null ? <><Star size={13} aria-hidden="true" />{formatNumber(place.rating, 1)} · </> : null}{place.count.toLocaleString("tr-TR")} yorum</span> : <span className={styles.resultMeta} />}
            <Button type="button" variant={added ? "ghost" : "outline"} disabled={added || full || addingId !== null} onClick={() => void add(place.placeId)}>
              {added ? "Eklendi" : addingId === place.placeId ? "Ekleniyor…" : "Ekle"}
            </Button>
          </li>
        );
      })}
    </ul>
  );

  const fresh = suggestions?.results.filter((place) => !existing.includes(place.placeId)) ?? [];

  return (
    <div className={styles.search}>
      <form className={styles.searchRow} role="search" onSubmit={(event) => void search(event)}>
        <Search size={18} aria-hidden="true" />
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={city ? `Rakibin adı, ör. Moda Kahve · ${city} içinde` : "Rakibin adı, ör. Moda Kahve"} aria-label="Google Haritalar'da rakip ara" autoComplete="off" />
        {cities.length > 1 ? <UnifiedSelect value={city} onValueChange={setCity} options={cities.map((item) => ({ value: item, label: item }))} ariaLabel="Aranacak şehir" className={styles.citySelect} /> : null}
        <Button type="submit" disabled={searching || remaining === 0}>{searching ? "Aranıyor…" : "Ara"}</Button>
      </form>
      {remaining !== null ? (
        <p className={styles.quota} role="status">
          {cities.length === 1 ? `Yalnız ${cities[0]} içinde aranır · ` : cities.length > 1 ? "Yalnız işletmenizin şehirlerinde aranır · " : ""}
          {remaining === 0 ? "Bugünkü yeni arama hakkınız doldu; önceki aramalarınız 24 saat açılabilir." : `Bugün ${remaining}/${SEARCH_DAILY_LIMIT} yeni arama hakkı`}{cached ? " · bu sonuç önbellekten, hak düşmedi" : ""}
        </p>
      ) : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {results?.some((place) => place.demo) ? <p className={styles.demoNote} role="note"><Chip tone="warning">Demo</Chip>Google Places anahtarı tanımlı olmadığı için yerel ortamda örnek işletmeler gösteriliyor; değerler gerçek değildir.</p> : null}
      {results ? (
        results.length ? (
          list(results, "Google sonuçları")
        ) : <p className={styles.hint} role="status">Sonuç bulunamadı. Adı farklı yazmayı ya da semt eklemeyi deneyin.</p>
      ) : (
        <section className={styles.suggest} aria-label="Yakınınızdaki öneriler">
          {suggestions?.missing === "address" ? (
            <p className={styles.hint}>Yakınınızdaki rakipleri önermemiz için Şirket ayarları › İşletme profili'nde merkez adresinizi girin.</p>
          ) : suggestError ? (
            <p className={styles.hint} role="status">{suggestError}</p>
          ) : !suggestions ? (
            <p className={styles.hint} role="status">Yakınınızdaki işletmeler aranıyor…</p>
          ) : (
            <>
              <p className={styles.suggestHead}><MapPin size={14} aria-hidden="true" />Yakınınızdaki {suggestions.keyword.toLocaleLowerCase("tr-TR")} işletmeleri<small>{suggestions.origin}</small></p>
              {fresh.length ? list(fresh, "Önerilen rakipler") : <p className={styles.hint}>2 km içinde önerilecek yeni işletme bulunamadı; adla arayabilirsiniz.</p>}
            </>
          )}
        </section>
      )}
    </div>
  );
}
