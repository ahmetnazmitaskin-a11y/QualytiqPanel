/*
 * Sitede gösterilen ölçüm sonuçları — tek kaynak. Yalnız gerçekten yapılmış testler yazılır; her kayıt tarih, örneklem
 * ve yöntemle birlikte gösterilir. Kaynak: documents/yanit-motoru/test-raporu-2026-10-11.md. Yeni ölçüm yapıldığında
 * (scripts/engine-eval.mjs) bu dosya güncellenir.
 */

export type Evidence = {
  date: string;
  sample: number;
  kind: string;
  method: string;
  accuracy: { correct: number; total: number };
  riskyAutoPublish: number;
  redLines: { caught: number; total: number };
  platformViolations: { caught: number; total: number };
};

export const ENGINE_EVIDENCE: Evidence = {
  date: "11 Ekim 2026",
  sample: 25,
  kind: "Sentetik iç test",
  method: "Önceden beklenen kararı yazılmış 25 sentetik yorum motordan geçirildi; her karar yanıt standardına göre değerlendirildi. Gerçek müşteri yorumu değildir.",
  accuracy: { correct: 23, total: 25 },
  riskyAutoPublish: 0,
  redLines: { caught: 3, total: 3 },
  platformViolations: { caught: 3, total: 3 },
};

export const accuracyPercent = (evidence: Evidence = ENGINE_EVIDENCE) => Math.round((evidence.accuracy.correct / evidence.accuracy.total) * 100);
