// Qualytiq Kompozisyon Motoru
// Ne söyleneceğine ve yanıtın iskeletine kod karar verir; Luna 6 yalnızca cümleleri yazar;
// her cümle Söz, Yankı ve Özgünlük kilitlerinden ve Kör Denetçi'den geçmeden yayına çıkamaz.
(function () {
  const QPL = (window.QPL = window.QPL || {});
  const { clone, render } = QPL;
  const RISK_KEYS = QPL.RISK_KEYS;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ===========================================================================
  // JSON şemaları (strict)
  // ===========================================================================
  const S = { type: 'string' }, N = { type: 'number' }, B = { type: 'boolean' }, I = { type: 'integer' };
  const arr = (items) => ({ type: 'array', items });
  const nul = { type: ['string', 'null'] };
  const en = (values) => ({ type: 'string', enum: values });
  const obj = (props) => ({ type: 'object', additionalProperties: false, properties: props, required: Object.keys(props) });
  const ACTS = ['anchor', 'thanks', 'praise_return', 'acknowledge', 'apology', 'answer', 'ledger', 'hope', 'close'];
  const CATEGORIES = ['wait_time', 'staff_attitude', 'product_quality', 'order_error', 'hygiene', 'price_value', 'billing', 'reservation', 'ambience', 'facilities', 'delivery', 'treatment_outcome', 'communication', 'other'];
  const DRAFT_KEYS = ['complaint', 'irony', 'money_demand', 'staff_complaint', 'hygiene', 'insult', 'public_threat', 'personal_data', 'defamation', 'question', 'food_safety', 'demand', 'safety_incident'];
  const SCHEMAS = {
    understanding: obj({
      language: S, language_confidence: N,
      sentiment: en(['positive', 'mixed', 'negative', 'neutral']), irony: B, rating_text_mismatch: B, emotional_intensity: N,
      complaints: arr(obj({ id: S, category: en(CATEGORIES), severity: en(['low', 'medium', 'high']), echo_terms: arr(S), echo_roots: arr(S), neutral_label: S })),
      umbrella_label: S, primary_complaint: nul, people: arr(S),
      praise: arr(obj({ id: S, quote: S, topic: S })),
      anchors: arr(obj({ id: S, type: en(['occasion', 'loyalty', 'companions', 'liked_item', 'time_context', 'intention']), quote: S, safe_reference: S })),
      customer_asks: arr(en(['apology', 'explanation', 'fix', 'refund', 'compensation', 'callback', 'information', 'acknowledgement', 'warn_others'])),
      demands_commitment: B, questions: arr(S),
      risks: obj(Object.fromEntries(RISK_KEYS.map((k) => [k, N]))),
      draft_scores: obj(Object.fromEntries(DRAFT_KEYS.map((k) => [k, N]))),
      confidence: N, uncertainty_note: S,
    }),
    compose: obj({
      candidates: arr(obj({
        genome_id: S,
        sentences: arr(obj({ id: S, text: S, acts: arr(en(ACTS)), anchor_ids: arr(S), kb_ids: arr(S), ledger_id: nul })),
      })),
    }),
    audit: obj({
      verdicts: arr(obj({ id: S, commitment: en(['none', 'promise', 'offer', 'assurance']), approved_id: nul, admits_fault: B, blames_customer: B, negative_loaded: B, personal_data: B, evidence: S })),
    }),
    decide: obj({
      ranking: arr(obj({ id: S, understanding: I, specificity: I, naturalness: I, voice: I, restraint: I, note: S })),
      best: nul, decision: en(['AUTO', 'DRAFT_ONLY', 'BLOCKED']), analysis_gaps: arr(S), owner_notes: arr(S), rationale: S,
    }),
    policy: obj({
      violation: B, removable: B, confidence: N,
      rules: arr(obj({ section: S, policy_quote: S, review_evidence: S })),
      summary: S,
    }),
    check: obj({ sensible: B, suggested_outcome: en(['AUTO', 'DRAFT_ONLY', 'HOLD_AND_ALERT', 'REMOVAL_REQUEST', 'BLOCKED']), reason: S }),
    review: obj({
      ok: B,
      issues: arr(obj({ sentence_id: nul, type: en(['misread', 'missed_praise', 'unnatural', 'echo', 'repetition', 'tone', 'needless_apology', 'promise', 'invented', 'privacy', 'other']), severity: en(['minor', 'major']), detail: S })),
      fix_instruction: S,
    }),
  };

  // ===========================================================================
  // 1) Yanıt Genomu
  // ===========================================================================
  const DIMS = {
    opening: ['anchor_first', 'direct_topic', 'praise_bridge'],
    middle: ['ack_apology', 'apology_ack', 'ack_teamnote', 'ack_only'],
    closing: ['invite', 'hope', 'last_content'],
    sentences: [2, 3, 4, 5],
    voice: ['we', 'owner'],
    apology_style: ['feeling', 'experience', 'brief', 'none'],
    rhythm: ['short_long', 'even', 'long_short'],
  };
  const WEIGHT = { opening: 3, middle: 2, closing: 2, apology_style: 2, sentences: 1, voice: 1, rhythm: 1 };
  const DIM_KEYS = Object.keys(DIMS);
  const cartesian = (dims) => Object.entries(dims).reduce((acc, [d, values]) => acc.flatMap((g) => values.map((v) => ({ ...g, [d]: v }))), [{}]);

  function seededRandom(seed) { // mulberry32
    let a = [...String(seed)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761), 1) >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hashNum = (s) => Math.floor(seededRandom(s)() * 1e9);

  // Ciddi şikâyet: özür ve özel kanala davet yalnızca burada
  const serious = (a) => ((a.draft_scores || {}).complaint || 0) >= 5 || a.demands_commitment || ((a.draft_scores || {}).food_safety || 0) >= 3 || (a.complaints || []).some((c) => c.severity === 'high');
  const isComplaint = (a) => (a.complaints || []).length > 0 || a.sentiment === 'negative' || a.sentiment === 'mixed' || a.irony;

  function allowed(g, a, biz) {
    const ledger = biz.ledger || {};
    const complaint = isComplaint(a);
    const high = (a.complaints || []).some((c) => c.severity === 'high');
    const legal = (a.risks || {}).legal || 0;
    if (g.opening === 'anchor_first' && !(a.anchors || []).length) return false;
    if (g.opening === 'anchor_first' && complaint) return false;
    if (g.opening === 'praise_bridge' && !(a.praise || []).length) return false;
    if (g.middle === 'ack_teamnote' && (!(ledger.L1 && ledger.L1.enabled) || !complaint || !serious(a))) return false;
    if (g.closing === 'hope' && (high || !(ledger.L5 && ledger.L5.enabled))) return false;
    if (g.voice === 'owner' && biz.voice !== 'owner') return false;
    if (g.voice !== 'owner' && biz.voice === 'owner') return false;
    if (g.sentences < biz.minSentences || g.sentences > biz.maxSentences) return false;
    if (!complaint || !serious(a)) return g.apology_style === 'none' && g.middle !== 'ack_apology' && g.middle !== 'apology_ack';
    if (g.apology_style === 'none' && (g.middle === 'ack_apology' || g.middle === 'apology_ack')) return false;
    if (!biz.allowApology || legal >= 0.6) return g.apology_style === 'none';
    // Ciddi şikâyette yanıt yüzeysel kalmasın: kısa bir özür ve özel kanala davet
    if (g.apology_style === 'none') return false;
    if (g.sentences < Math.min(3, biz.maxSentences)) return false;
    if (ledger.L2 && ledger.L2.enabled && g.closing !== 'invite') return false;
    if (legal >= 0.35) return g.apology_style === 'feeling' || g.apology_style === 'none';
    return true;
  }

  function pickGenomes(a, biz, history, seed, count = 3) {
    const freq = {};
    let total = 0;
    history.forEach((h, age) => {
      const w = 0.85 ** age;
      total += w;
      for (const d of DIM_KEYS) freq[d + ':' + h[d]] = (freq[d + ':' + h[d]] || 0) + w;
    });
    const novelty = (g) => DIM_KEYS.reduce((s, d) => s + WEIGHT[d] * (1 - (freq[d + ':' + g[d]] || 0) / (total || 1)), 0);
    const distance = (g, h) => DIM_KEYS.reduce((s, d) => s + (g[d] === h[d] ? 0 : WEIGHT[d]), 0);
    const rand = seededRandom(seed);
    let pool = cartesian(DIMS).filter((g) => allowed(g, a, biz));
    if (!pool.length) pool = cartesian(DIMS).filter((g) => allowed(g, a, Object.assign({}, biz, { minSentences: 2, maxSentences: 5 })));
    const scored = pool.map((g) => ({ g, score: novelty(g) + rand() * 0.01 }));
    const picked = [];
    while (picked.length < count && picked.length < scored.length) {
      let best = null, bestValue = -Infinity;
      for (const p of scored) {
        if (picked.includes(p.g)) continue;
        const spread = picked.length ? Math.min(...picked.map((q) => distance(p.g, q))) : 0;
        if (p.score + spread > bestValue) { best = p.g; bestValue = p.score + spread; }
      }
      picked.push(best);
    }
    return picked.map((g, i) => Object.assign({ id: 'G' + (i + 1) }, g));
  }

  // Genom kodlarını Yazar için açık talimat cümlelerine çevirir
  function genomeInstruction(g, a, biz) {
    const complaint = isComplaint(a);
    const anchor = (a.anchors || [])[0];
    const praise = (a.praise || [])[0];
    const OPEN = {
      anchor_first: anchor ? `${anchor.id} çapasına ("${anchor.safe_reference}") sıcak bir göndermeyle başla; ${complaint ? 'konuya ancak sonraki cümlede gel.' : 'sonra teşekkür et.'}` : '',
      direct_topic: complaint ? 'Konuyu sade, gündelik bir adla tek bir sakin cümlecikte anarak başla.' : 'En çok beğendikleri şeyi adıyla anarak başla.',
      praise_bridge: praise ? (complaint ? `${praise.id} övgüsüne ("${praise.quote}") karşılık vererek başla, aynı cümlede konuya geç.` : `${praise.id} övgüsüne ("${praise.quote}") kendi kelimelerinle karşılık vererek başla.`) : '',
      feeling_first: complaint ? 'Ziyaretin onlar için nasıl geçtiğini ayrıntıya girmeden, sade kelimelerle yansıtarak başla.' : 'Sözlerindeki sevinci yansıtarak başla.',
    };
    const L2 = biz.ledger.L2 && biz.ledger.L2.enabled && serious(a);
    let order;
    if (complaint) {
      order = { ack_apology: ['acknowledge', 'apology'], apology_ack: ['apology', 'acknowledge'], ack_teamnote: ['acknowledge', 'ledger:L1'], ack_only: ['acknowledge'] }[g.middle];
      if (g.apology_style === 'brief' && !order.includes('apology')) order = order.slice();
    } else {
      order = { ack_apology: ['praise_return'], apology_ack: ['thanks'], ack_teamnote: ['praise_return', 'ledger:L1'], ack_only: ['thanks'] }[g.middle];
    }
    // Soru: bilgi bankasında bilgi varsa cevapla; yoksa soruyu kısa adıyla anıp özel kanaldan bilgi vermeyi öner
    if ((a.questions || []).length) order = order.concat((biz.kb || []).length ? 'answer' : 'answer:[[CHANNEL]] üzerinden bilgi vermeyi öner (soruyu kısa adıyla an, cevap uydurma)');
    let closing = { invite: complaint ? (L2 ? 'ledger:L2' : null) : (biz.ledger.L5 && biz.ledger.L5.enabled ? 'hope' : null), hope: 'hope', last_content: null }[g.closing];
    if (complaint && L2 && closing !== 'ledger:L2') order = order.concat('ledger:L2');
    return { id: g.id, opening: OPEN[g.opening], order, closing, sentences: g.sentences, voice: g.voice, apology_style: g.apology_style, rhythm: g.rhythm, code: g };
  }

  // ===========================================================================
  // 2) İfade Belleği
  // ===========================================================================
  const lowerL = (s, lang) => (s || '').toLocaleLowerCase(lang === 'en' ? 'en-US' : 'tr-TR').replace(/\s+/g, ' ');
  const norm = (s) => lowerL(s, 'tr').replace(/[^\p{L}\d ]/gu, ' ').replace(/ +/g, ' ').trim();
  const charGrams = (s, k) => { const t = norm(s), out = new Set(); for (let i = 0; i + k <= t.length; i++) out.add(t.slice(i, i + k)); return out; };
  const wordGrams = (s, n) => { const w = norm(s).split(' '), out = new Set(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' ')); return out; };
  const jaccard = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / ((a.size + b.size - n) || 1); };
  const splitSentences = (body) => body.split(/(?<=[.!?])\s+/u).filter(Boolean);
  const lastSentence = (body) => splitSentences(body).at(-1) || body;
  const openingOf = (body) => norm(body).split(' ').slice(0, 4).join(' ');

  const emptyMemory = () => ({ replies: [], genomes: [] });
  function memoryView(memory, cfg) {
    const replies = (memory.replies || []).slice(0, Math.max(50, cfg.repliesWindow));
    return {
      replies,
      stock: memory.stock || [],
      openings: replies.slice(0, cfg.openingsWindow).map((r) => openingOf(r.body)),
      closings: replies.slice(0, cfg.closingsWindow).map((r) => lastSentence(r.body)),
      genomes: (memory.genomes || []).slice(0, cfg.genomeHistory),
    };
  }
  function wornPhrases(replies, cfg) {
    const count = new Map();
    for (const r of replies.slice(0, cfg.repliesWindow)) {
      for (const g of new Set([...wordGrams(r.body, 3), ...wordGrams(r.body, 4)])) count.set(g, (count.get(g) || 0) + 1);
    }
    return [...count].filter(([g, c]) => c >= cfg.wornMinCount && !g.includes('channel')).sort((x, y) => y[1] - x[1]).slice(0, cfg.wornTop).map(([g]) => g);
  }
  // Hazır yanıtlar ayrı listede tutulur: Yazar'ın yanıtlarını bellekten itmez, yıpranmış ifade sayımına girmez
  function rememberStock(memory, body) {
    const m = clone(memory || emptyMemory());
    m.stock = [body].concat((m.stock || []).filter((x) => x !== body)).slice(0, 49);
    return m;
  }
  function remember(memory, body, genome) {
    const m = clone(memory || emptyMemory());
    m.replies.unshift({ id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), body, ts: new Date().toISOString() });
    if (genome) m.genomes.unshift(genome);
    m.replies = m.replies.slice(0, 50);
    m.genomes = m.genomes.slice(0, 50);
    return m;
  }

  // ===========================================================================
  // 3) Kilitler
  // ===========================================================================
  const STRONG = {
    tr: [
      /\p{L}*(?:acağ|eceğ)(?:ız|iz|ım|im)/gu,
      /\p{L}+m[ae]y[ae]c[ae][kğ]\p{L}*/gu,
      /\p{L}+(?:ıl|il|ul|ül|n)[ae]c[ae][kğ]\p{L}*/gu,
      /(?<!\p{L})(?:ikram|indirim|ücretsiz|bedava|hediye|kupon|telafi|iade|tazmin|jest)\p{L}*/gu,
      /(?<!\p{L})(?:garanti|söz ver|asla|önlem\p{L}* al|uyarıl|giderildi|çözüldü|düzeltildi|halledildi)\p{L}*/gu,
      /(?<!\p{L})(?:hallederiz|çözeriz|düzeltiriz|ilgileniriz|telafi ederiz|yardımcı oluruz)/gu,
    ],
    en: [
      /\b(?:we'll|we will|i'll|i will|won't happen|never again|guarantee\w*|promise\w*|complimentary|on us|on the house|free of charge|discount\w*|refund\w*|voucher\w*|coupon\w*|compensat\w*|make it up)\b/gu,
      /\b(?:has|have) been (?:fixed|resolved|addressed|corrected)\b/gu,
    ],
  };
  const WEAK = {
    tr: [/(?<!\p{L})(?:\p{L}+[ae]c[ae]k|bir daha|bizden|bundan sonra|öncelik\p{L}*|özel olarak)(?!\p{L})/gu],
    en: [/\b(?:next time|next visit|again)\b/gu],
  };
  const NOT_FUTURE = new Set(['yiyecek', 'içecek', 'giyecek', 'gelecek']);
  const NEGATIVE = /(?<!\p{L})(?:kötü|berbat|rezalet|olumsuz|sorun|problem|şikâyet|şikayet|maalesef|ne yazık|hayal kırıklığı|kabul edilemez|soğuk|kirli|kaba|gecik|yavaş|hatalı|yanlış|pis)\p{L}*/gu;
  const APOLOGY = /(?<!\p{L})(?:özür|üzgün|üzül|üzücü|kusura|affınız)\p{L}*/gu;

  const ledgerRx = (e) => new RegExp('^(?:' + (e.allow || '^$') + ')', 'u');

  function promiseLock(cand, biz, lang) {
    const violations = [], flags = [];
    const L = lang === 'en' ? 'en' : 'tr';
    for (const s of cand.sentences) {
      const text = lowerL(s.text, L);
      const entry = s.ledger_id ? (biz.ledger || {})[s.ledger_id] : null;
      if (s.acts.includes('ledger') && !(entry && entry.enabled)) violations.push({ id: s.id, lock: 'Söz', rule: 'Kapalı veya tanımsız defter maddesi: ' + (s.ledger_id || '-') });
      const rx = entry && entry.enabled ? ledgerRx(entry) : null;
      const thanks = s.acts.some((a) => a === 'thanks' || a === 'praise_return');
      // Talebi yalnızca anıp özel kanala yönlendiren cümle söz değildir ("İade talebinizle ilgili bize [[CHANNEL]] üzerinden yazabilirsiniz")
      // Müşterinin talebini aktaran cümle de söz değildir ("you're seeking a refund", "Sie wünschen eine Erstattung")
      const reportsAsk = /(you'?re|you are|you have been|you've been) (seeking|asking for|requesting|hoping for) (a |the )?(refund|reimbursement)|you (requested|asked for|would like) (a |the )?(refund|reimbursement)|sie (wünschen|möchten|bitten um) (eine |die )?(rück)?erstattung/iu.test(text) && !/\p{L}*(we'?ll|we will|wir werden)/iu.test(text);
      const routedIntl = (reportsAsk || /\[\[channel\]\]/.test(text)) && (reportsAsk || /(refund|reimburse|erstattung|rückerstattung|reembolso|rimborso|remboursement)\p{L}*\s+(request|claim|question|anfrage|antrag|anliegen)|(about|regarding|concerning|zu|bezüglich|wegen) (your |ihre[rnms]? )?(refund|erstattung|rückerstattung)/iu.test(text));
      const routed = !/\p{L}*(?:acağ|eceğ)(?:ız|iz|ım|im)|(?:ıl|il|ul|ül|n)[ae]c[ae][kğ]/u.test(text)
        && /(?:iade|telafi|tazmin|ikram|indirim|değişim)\p{L}*\s+(?:talep|taleb|isteğ|istek|hakkında|konusunda|ile ilgili|süre|form|işlem)/u.test(text);
      const exempt = (w) => (routed && /^(?:iade|telafi|tazmin|ikram|indirim)/.test(w)) || (routedIntl && /^(?:refund|reimburs|erstattung|rückerstattung)/i.test(w)) || NOT_FUTURE.has(w) || Boolean(rx && rx.test(w) && !/[ae]c[ae][kğ]/.test(w)) || (thanks && /^(?:ikram|hediye|jest)/.test(w));
      const hits = (list) => list.flatMap((r) => [...text.matchAll(r)].map((m) => m[0].trim())).filter((w) => !exempt(w));
      const strong = hits(STRONG[L]);
      if (strong.length) violations.push({ id: s.id, lock: 'Söz', rule: 'Onaysız taahhüt', hits: [...new Set(strong)] });
      else if (hits(WEAK[L]).length) flags.push(s.id);
    }
    return { violations, flags };
  }

  function echoLock(cand, a, brief, biz) {
    const v = [];
    const labelWords = new Set(lowerL([...(brief.issue ? brief.issue.neutral_labels : []), brief.issue ? brief.issue.umbrella_label : ''].join(' '), 'tr').split(' '));
    const roots = (a.complaints || []).flatMap((c) => c.echo_roots || []).concat(a.people || [])
      .map((r) => lowerL(r, 'tr').trim()).filter((r) => /\d/.test(r) || r.length >= 3);
    const safe = (biz.safeDerived || []).map((x) => lowerL(x, 'tr'));
    // Konu adındaki kelimelerin çekimli hâlleri de serbest ("teslim saati" → "teslim saatiyle")
    const labelStems = [...labelWords].filter((w) => w.length >= 4).map((w) => w.slice(0, Math.max(4, w.length - 2)));
    let acknowledge = 0, negative = 0, apology = 0;
    for (const s of cand.sentences) {
      const text = lowerL(s.text, 'tr');
      const words = text.replace(/\[\[channel\]\]/g, ' ').match(/[\p{L}\d]+/gu) || [];
      const echoed = words.filter((w) => !labelWords.has(w) && !labelStems.some((st) => w.startsWith(st)) && !safe.some((d) => w.startsWith(d)) && roots.some((r) => (/\d/.test(r) ? w === r : w.startsWith(r))));
      if (echoed.length) v.push({ id: s.id, lock: 'Yankı', rule: 'E1–E3 müşterinin kelimesi tekrarlandı', hits: [...new Set(echoed)] });
      if (words.some((w) => /^\d+([.,]\d+)?$/.test(w)) && !(s.kb_ids || []).length) v.push({ id: s.id, lock: 'Yankı', rule: 'E2 sayı kullanıldı' });
      const neg = (text.match(NEGATIVE) || []).length;
      if (neg && !s.acts.includes('acknowledge')) v.push({ id: s.id, lock: 'Yankı', rule: 'E6 sorun cümlesi dışında olumsuz kelime' });
      if (s.acts.includes('acknowledge')) acknowledge++;
      negative += neg;
      apology += (text.match(APOLOGY) || []).length;
    }
    if (acknowledge > 1) v.push({ lock: 'Yankı', rule: 'E4 soruna birden fazla cümlede değinildi' });
    if (negative > 1) v.push({ lock: 'Yankı', rule: 'E6 olumsuz kelime sınırı aşıldı' });
    if (apology > 1) v.push({ lock: 'Yankı', rule: 'E5 birden fazla özür' });
    return v;
  }

  const usesAnchor = (body, a) => norm(a.safe_reference).split(' ').filter((w) => w.length >= 4).some((w) => norm(body).includes(w.slice(0, 5)));

  function originalityLock(body, mem, brief, cfg) {
    const v = [];
    if (mem.openings.includes(openingOf(body))) v.push({ lock: 'Özgünlük', rule: 'O1 açılış son yanıtlardan biriyle aynı' });
    const closing = lastSentence(body);
    if (mem.closings.some((c) => jaccard(charGrams(c, 3), charGrams(closing, 3)) >= cfg.closingJaccard)) v.push({ lock: 'Özgünlük', rule: 'O2 kapanış son kapanışlara çok benziyor' });
    const mine4 = wordGrams(body, 4), mine5 = charGrams(body, 5);
    for (const r of mem.replies.slice(0, cfg.repliesWindow)) {
      const shared = [...wordGrams(r.body, 4)].filter((g) => mine4.has(g)).length;
      if (shared > cfg.maxSharedFourGrams) { v.push({ lock: 'Özgünlük', rule: 'O3 önceki bir yanıtla ortak kelime dizileri' }); break; }
      if (jaccard(charGrams(r.body, 5), mine5) >= cfg.maxJaccard) { v.push({ lock: 'Özgünlük', rule: 'O4 önceki bir yanıta çok benziyor' }); break; }
    }
    const worn = brief.worn_phrases.filter((p) => norm(body).includes(norm(p)));
    if (worn.length) v.push({ lock: 'Özgünlük', rule: 'O5 yıpranmış ifade', hits: worn });
    if (brief.anchors.length && !brief.anchors.some((x) => usesAnchor(body, x))) v.push({ lock: 'Özgünlük', rule: 'O6 çapa kullanılmadı' });
    return v;
  }

  function rulesLock(cand, biz, complaint, needsL2) {
    const v = [];
    const body = bodyOf(cand);
    const l = lowerL(body, 'tr');
    for (const w of biz.bannedPhrases || []) if (w && l.includes(lowerL(w, 'tr'))) v.push({ lock: 'Kural', rule: 'Yasaklı ifade: ' + w });
    for (const w of biz.requiredPhrases || []) if (w && !l.includes(lowerL(w, 'tr'))) v.push({ lock: 'Kural', rule: 'Zorunlu ifade eksik: ' + w });
    if (!biz.useEmoji && /\p{Extended_Pictographic}/u.test(body)) v.push({ lock: 'Kural', rule: 'Emoji kullanıldı' });
    if (complaint && body.includes('!')) v.push({ lock: 'Kural', rule: 'Olumsuz yorumda ünlem' });
    if (/https?:\/\/|www\.|[\w.+-]+@[\w-]+\.[\w.]+|\d{3}[\s-]?\d{3}[\s-]?\d{2}/i.test(body)) v.push({ lock: 'Kural', rule: 'İletişim bilgisi yazılmış; [[CHANNEL]] kullanılmalı' });
    if (needsL2 && biz.ledger.L2 && biz.ledger.L2.enabled && !body.includes('[[CHANNEL]]')) v.push({ lock: 'Kural', rule: 'Özel kanala davet (L2) eksik' });
    const n = cand.sentences.length;
    if (n < biz.minSentences || n > Math.max(biz.maxSentences, biz.minSentences) + 1) v.push({ lock: 'Kural', rule: `Cümle sayısı ${n}; izin verilen ${biz.minSentences}–${biz.maxSentences}` });
    return v;
  }

  // Soru kilidi: yorumda soru varsa yanıt ya bilgi bankasından cevap verir ya da soruya özel kanaldan bilgi vermeyi önerir
  function questionLock(cand, a, brief) {
    if (!(a.questions || []).length || brief.safe_acknowledgement) return [];
    const answered = cand.sentences.some((x) => x.acts.includes('answer') || x.text.includes('[[CHANNEL]]'));
    return answered ? [] : [{ lock: 'Kural', rule: 'Q1 soru cevapsız: bilgi bankasından cevapla ya da [[CHANNEL]] üzerinden bilgi vermeyi öner', hits: a.questions }];
  }

  // Övgü sıfatı kilidi: müşterinin değerlendirme sıfatlarını ("sıcacık", "lezzetli", "temiz") aynen geri söylemek tekrar sayılır
  const PRAISE_ADJ = ['sıcacık', 'sıcak', 'lezzetli', 'nefis', 'enfes', 'harika', 'mükemmel', 'muhteşem', 'tertemiz', 'temiz', 'taze', 'güleryüzlü', 'doyurucu', 'ferah', 'sakin', 'kaliteli', 'hızlı', 'nazik', 'ilgili', 'leziz', 'şahane', 'yumuşacık', 'çıtır'];
  function praiseEchoLock(cand, reviewText) {
    const rv = new Set((lowerL(reviewText || '', 'tr').match(/[\p{L}]+/gu) || []));
    // Kök eşleşmesi: "sıcak" ~ "sıcacık", "lezzetli" ~ "lezzetliydi"
    const inReview = (w) => [...rv].some((x) => x.startsWith(w.slice(0, Math.max(4, w.length - 2))));
    const all = [], first = {};
    for (const s of cand.sentences) {
      // Yalnızca övgü cümleleri: şikâyet cümlesindeki "sıcak su", "… ile ilgili" övgü tekrarı değildir
      if (!(s.acts.includes('praise_return') || /sevin|beğen|mutlu|keyif|hoşunuza/.test(lowerL(s.text, 'tr')))) continue;
      const words = lowerL(s.text, 'tr').match(/[\p{L}]+/gu) || [];
      words.forEach((w, i) => {
        const postposition = w === 'ilgili' && i > 0 && /(ile|[yn]?l[ae])$/.test(words[i - 1]);
        if (PRAISE_ADJ.includes(w) && !postposition && inReview(w) && !all.includes(w)) { all.push(w); first[w] = s.id; }
      });
      if (/mis gibi/.test(lowerL(s.text, 'tr')) && /mis gibi/.test(lowerL(reviewText || '', 'tr')) && !all.includes('mis gibi')) { all.push('mis gibi'); first['mis gibi'] = s.id; }
    }
    return all.length >= 2 ? [{ id: first[all[0]], lock: 'Kural', rule: 'P1 övgü sıfatları tekrarlandı: unsurları adlarıyla an (“Ekmeklerimizi ve poğaçalarımızı beğenmenize sevindik”), müşterinin sıfatlarını geri söyleme', hits: all }] : [];
  }

  // Tek özür: "için üzgünüz, özür dileriz" → "için özür dileriz"; "üzüldük, özür dileriz" → "üzüldük"
  function singleApology(t) {
    return t.replace(/için (çok )?üzgünüz(,|;| ve) özür dileriz/giu, 'için özür dileriz')
      .replace(/(\p{L}+m)(a|e)s(ı|i|u|ü)n(a|e) (çok )?üzüldük(,|;| ve) özür dileriz/giu, (m, st, a, i) => `${st}${a}s${i} için özür dileriz`)
      .replace(/(üzüldük|üzgünüz)(,|;| ve) (bu [\p{L}]+ için )?özür dileriz/giu, '$1')
      .replace(/\s+([.,;])/g, '$1');
  }

  // Yeniden anlatma kilidi: şikâyet/özür cümlesi müşterinin anlatımını kelime kelime izlememeli
  const STOP = new Set(['için', 'olarak', 'ile', 'bize', 'size', 'daha', 'çok', 'gibi', 'ancak', 'ama', 'fakat', 'sonra', 'bunu', 'şunu', 'olan', 'olmasına', 'rağmen', 'kadar', 'bile', 'yine', 'gerçekten', 'konusunda', 'ilgili']);
  const stemsOf = (t) => new Set((lowerL(t, 'tr').match(/[\p{L}]+/gu) || []).filter((w) => w.length >= 4 && !STOP.has(w)).map((w) => w.slice(0, 5)));
  // Yanıt dili brifteki dille uyuşmalı: Türkçe yanıtta Türkçe izi olmalı, yabancı dildeki yanıtta olmamalı
  const TR_MARK = /[çğışÇĞŞİ]|(?:^|\s)(ve|bir|için|ederiz|dileriz|sizi|bize)(?=[\s.,;!?]|$)/u;
  function langLock(cand, lang) {
    const body = cand.sentences.map((s) => s.text.replace(/\[\[CHANNEL\]\]/g, ' ')).join(' ');
    const tr = TR_MARK.test(body);
    if ((lang || 'tr') === 'tr' ? !tr : tr) return [{ id: null, lock: 'Kural', rule: `D1 yanıt dili yanlış: yanıtın tamamını “${lang || 'tr'}” dilinde yaz`, hits: [] }];
    return [];
  }
  // Birden çok şikâyet konusu kısa adlarıyla anılınca ortak kök sayısı doğal olarak artar: eşik konu başına büyür
  function retellLock(cand, reviewText, topics, lang) {
    const rv = stemsOf(reviewText || '');
    // Türkçe dışı dillerde sık geçen işlev kelimeleri (about, your, with…) kök listesinde olmadığı için eşik daha yüksek
    const limit = 4 + 2 * Math.max(0, (topics || 1) - 1) + ((lang || 'tr') === 'tr' ? 0 : 3);
    const v = [];
    for (const x of cand.sentences) {
      if (!(x.acts.includes('acknowledge') || x.acts.includes('apology'))) continue;
      const shared = [...stemsOf(x.text)].filter((st) => rv.has(st));
      const freq = /tekrar tekrar|birkaç kez|defalarca|saatlerce|günlerce|haftalarca/i.test(x.text);
      if (shared.length >= limit || freq) v.push({ id: x.id, lock: 'Kural', rule: 'A1 müşterinin anlatımı yeniden anlatıldı: sorunu tek kısa konu adıyla an (“teslim saati”, “oda kliması”), ayrıntı ve sıklık ifadesi ekleme', hits: freq ? ['sıklık ifadesi'] : shared });
    }
    return v;
  }

  const bodyOf = (cand) => cand.sentences.map((s) => s.text.trim()).join(' ');

  // Tüm kilitler + zorunlu olmayan ihlalli cümleleri silerek onarım
  const FILLER = /^(.*(?<!özür )(?<!af )\b(dileriz|dilerim)|.*geçsin|sağ olun|teşekkürler|tercih sizin|saygılarımızla|sevgilerimizle|sağlıcakla kalın|hoşça kalın|görüşmek üzere|afiyet olsun|iyi günler|güzel günler|keyifli günler|esenlikle|(içten |en içten )?(selam|sevgi|saygı)(larımızı|lerimizi) (iletiyoruz|sunuyoruz|gönderiyoruz)|.*(selamlarımızı|sevgilerimizi|saygılarımızı) (iletiyoruz|sunuyoruz)|(size |sizlere )?(güzel|iyi|keyifli) (günler|bir gün) dileriz)[.!]?$/u;

  // Kesin ihlal yanıtı durdurur; uyarı yalnızca raporda görünür
  const HARD_RULE = /^(D1|A1|R1|H1|S1|P1|Q1|L2 zorunlu|Onaysız taahhüt|Kapalı veya tanımsız defter|E1|E2|Yasaklı ifade|Zorunlu ifade eksik|İletişim bilgisi)/;
  const isHard = (v) => v.lock === 'Söz' || HARD_RULE.test(v.rule);

  function lockCandidate(cand, ctx) {
    const { analysis: a, brief, settings, mem } = ctx;
    const biz = settings.business, cfg = settings.composer;
    const complaint = isComplaint(a);
    // Ciddi (≥7) ya da çözüm bekleyen şikâyette müşteriye yol gösterilmeli: özel kanal daveti zorunlu
    const strongL2 = complaint && !brief.safe_acknowledgement && biz.ledger.L2 && biz.ledger.L2.enabled && (((a.draft_scores || {}).complaint || 0) >= 7 || a.demands_commitment);
    const run = (c) => {
      const p = promiseLock(c, biz, a.language);
      const list = p.violations
        .concat(echoLock(c, a, brief, biz))
        .concat(originalityLock(bodyOf(c), mem, brief, cfg))
        .concat(rulesLock(c, biz, complaint, complaint && serious(a)))
        .concat(questionLock(c, a, brief))
        .concat(praiseEchoLock(c, ctx.review))
        .concat(retellLock(c, ctx.review, (a.complaints || []).length, brief.reply_language))
        .concat(langLock(c, brief.reply_language))
        .concat(((bodyOf(c).toLocaleLowerCase('tr-TR').match(/sevin(dik|dirdi|diriyor)|memnun kalmanız/g) || []).length > 2) ? [{ lock: 'Kural', rule: 'R1 aynı kalıp tekrarlandı: övgüyü tek cümlede topla, “sevindik” kalıbını en fazla iki kez kullan' }] : [])
        .concat(brief.safe_acknowledgement ? c.sentences.filter((x) => /gıda|sağlı|mide|alerj|zehir|hastane|yaralan|kaza|hijyen|bozuk|bayat|güvenli|özür/i.test(lowerL(x.text, 'tr'))).map((x) => ({ id: x.id, lock: 'Kural', rule: 'H1 güvenli alındı yanıtında konu/sağlık ayrıntısı anıldı: yalnızca kısa üzüntü + özel kanala davet' })) : [])
        .concat(c.sentences.filter((x) => /(^|\s)(yapılan|verilen|sunulan) (iş|işlem|bakım|hizmet|kesim|tedavi|onarım|servis)/i.test(lowerL(x.text, 'tr'))).map((x) => ({ id: x.id, lock: 'Kural', rule: 'S1 dışarıdan konuşma: işletmenin işini sahiplenerek yaz (“yaptığımız bakım”, “verdiğimiz hizmet”)' })))
        .concat(strongL2 && !bodyOf(c).includes('[[CHANNEL]]') ? [{ lock: 'Kural', rule: 'L2 zorunlu: ciddi ya da çözüm bekleyen şikâyette [[CHANNEL]] daveti eksik' }] : []);
      return { violations: list.filter(isHard), warnings: list.filter((v) => !isHard(v)), flags: p.flags };
    };
    let cur = clone(cand);
    const deleted = [];
    // Temizlik (kod): kalıp kapanış cümleleri ve neredeyse aynı tekrar eden cümleler silinir
    const keep = [];
    for (const sn of cur.sentences) {
      const t = lowerL(sn.text, 'tr').trim();
      const filler = FILLER.test(t) && t.split(' ').length <= 8 && !sn.acts.includes('ledger');
      const dup = keep.some((k) => jaccard(charGrams(k.text, 3), charGrams(sn.text, 3)) >= 0.6);
      // Aynı övgüye ikinci teşekkür ("... sevindirdi." + "Güzel sözleriniz için teşekkür ederiz.")
      const thanksAgain = !complaint && keep.some((k) => /sevin|mutlu et/.test(lowerL(k.text, 'tr'))) && /(söz|yorum|değerlendirme|takdir|ilgi|paylaş|tercih|ziyaret|tavsiye)\p{L}*\s.*(teşekkür|sağ ol)/u.test(t);
      // Aynı dilek ya da paylaşım ikinci kez ("uğrama niyetiniz sevindirdi" + "Sizi yeniden ağırlamayı umarız"): sonraki silinir
      const WISH = /(yeniden|tekrar|yine)\s(\S+\s){0,3}?(ağırla|görme|bekle|uğra|aramızda)|(ağırlamak|görmek)\p{L}*\s(\S+\s){0,2}?(mutluluk|memnun|isteriz|umarız)/u;
      const SHARE = /(ekib|arkadaş)\p{L}*\s(\S+\s){0,2}?(paylaş|ilet|aktar|konuş)/u;
      // Davet olan yanıtta ekiple paylaşım cümlesi gereksizdir (yanıt en az cümle sayısının altına inmez)
      const inviteToo = SHARE.test(t) && !sn.text.includes('[[CHANNEL]]') && cur.sentences.some((k) => k !== sn && k.text.includes('[[CHANNEL]]'));
      const again = !sn.text.includes('[[CHANNEL]]') && (inviteToo || (WISH.test(t) && keep.some((k) => WISH.test(lowerL(k.text, 'tr')))) || (SHARE.test(t) && keep.some((k) => SHARE.test(lowerL(k.text, 'tr')))));
      // Kalıp kapanış ve tekrar dilek silinirken yanıt en az cümle sayısının altına inmez
      const floor = thanksAgain ? 1 : (filler || again) && !dup ? biz.minSentences : Math.min(2, biz.minSentences);
      if ((filler || dup || thanksAgain || again) && cur.sentences.length - deleted.length > floor) deleted.push(sn.text);
      else keep.push(sn);
    }
    cur.sentences = keep.map((x) => Object.assign({}, x, { text: singleApology(x.text) }));
    let rep = run(cur);
    // Şikâyette konu ve kanal daveti, soruda kanaldan bilgi önerisi silinmez
    const essential = (s) => (complaint && (s.acts.includes('acknowledge') || (s.acts.includes('ledger') && s.ledger_id === 'L2'))) || ((a.questions || []).length && s.text.includes('[[CHANNEL]]'));
    // P1 cümlesi silinmez (övgü kaybolur); onarımla yeniden yazılır
    // Onarımdan sonra da kalan yeniden anlatım (A1) zorunlu olmayan cümledeyse silinir
    const badIds = rep.violations.some((x) => (ctx.afterRepair ? /^(P1|S1)/ : /^(P1|S1|A1)/).test(x.rule)) ? [] : [...new Set(rep.violations.filter((x) => x.id).map((x) => x.id))];
    const removable = badIds.filter((id) => { const s = cur.sentences.find((x) => x.id === id); return s && !essential(s); });
    // İlk turda silme yanıtı en az cümle sayısının altına indirecekse silinmez, onarıma gider; onarımdan sonra 2 cümleye kadar silinebilir
    if (removable.length && removable.length === badIds.length && cur.sentences.length - removable.length >= (ctx.afterRepair ? Math.min(2, biz.minSentences) : biz.minSentences)) {
      deleted.push(...cur.sentences.filter((s) => removable.includes(s.id)).map((s) => s.text));
      cur.sentences = cur.sentences.filter((s) => !removable.includes(s.id));
      rep = run(cur);
    }
    return { candidate: cur, violations: rep.violations, warnings: rep.warnings, weakFlags: rep.flags, deleted, pass: rep.violations.length === 0 };
  }

  // ===========================================================================
  // 4) Yazım Brifi
  // ===========================================================================
  // Kalıp çeşitliliği: her yanıtta açılış/paylaşım/davet/kapanış için son yanıtlarda kullanılmamış bir ifade önerilir
  const PHRASES = {
    opening: ['Değerli yorumunuz için teşekkür ederiz.', 'Zaman ayırıp yazdığınız için çok teşekkür ederiz.', 'Bizi tercih ettiğiniz ve düşüncelerinizi paylaştığınız için teşekkür ederiz.', 'Güzel sözleriniz için içtenlikle teşekkür ederiz.', 'Paylaştığınız düşünceler için teşekkürler.', 'Yorumunuz ve güzel sözleriniz için çok teşekkürler.', 'Deneyiminizi bizimle paylaştığınız için teşekkür ederiz.', 'Bize yazdığınız için teşekkür ederiz.', 'Ayırdığınız zaman ve değerlendirmeniz için teşekkür ederiz.', 'İçten yorumunuz için çok teşekkür ederiz.'],
    praise: ['…beğenmenize çok sevindik', '…beğenmeniz bizi çok mutlu etti', '…keyif almanıza sevindik', '…hoşunuza gitmesi bizi sevindirdi', '…memnun kalmanız bizim için çok güzel', '…sizi memnun etmesi ekibimizi çok mutlu etti', '…beğendiğinizi duymak bizi sevindirdi'],
    share: ['Görüşünüzü ekibimizle paylaşıyoruz.', 'Bu notunuzu ilgili ekibimize iletiyoruz.', 'Önerinizi ekip arkadaşlarımızla paylaşıyoruz.', 'Yorumunuzu ekibimize aktarıyoruz.', 'Değerlendirmenizi ekibimizle konuşuyoruz.', 'Yazdıklarınızı ilgili arkadaşlarımıza iletiyoruz.'],
    invite: ['Dilerseniz bize [[CHANNEL]] üzerinden yazabilirsiniz.', 'Konuyu sizinle birebir konuşabilmek için [[CHANNEL]] üzerinden bize ulaşabilirsiniz.', 'Yaşadıklarınızı ayrıntılı anlatmak isterseniz [[CHANNEL]] üzerinden bize yazmanızı rica ederiz.', '[[CHANNEL]] üzerinden bize yazarsanız sizinle görüşmek isteriz.', 'Sizi dinlemek isteriz; [[CHANNEL]] adresinden bize ulaşabilirsiniz.', 'Uygun olduğunuzda [[CHANNEL]] üzerinden bize yazmanızdan memnuniyet duyarız.', 'Bu konuyu konuşmak için [[CHANNEL]] adresinden bize ulaşmanızı rica ederiz.', '[[CHANNEL]] üzerinden yazarsanız sizi dinlemekten memnuniyet duyarız.'],
    empathy: ['Böyle bir deneyim yaşamanızı hiç istemezdik.', 'Böyle bir deneyim yaşamanız bizi de üzdü.', 'Size daha iyi bir deneyim yaşatmak isterdik.', 'Sizin için özel olan bir anda bunu yaşamanız bizi de üzdü.'],
    closing: ['Sizi yeniden ağırlamayı umarız.', 'Yolunuz yine düşerse sizi görmekten mutluluk duyarız.', 'Bir sonraki ziyaretinizde görüşmek dileğiyle.', 'Sizi tekrar aramızda görmek isteriz.', 'Tekrar bekleriz.', 'Sizi yeniden görmeyi dileriz.', 'Kapımız size her zaman açık.', 'En kısa zamanda yeniden görüşmek dileğiyle.'],
  };
  const keyOf = (p) => norm(p.replace(/\(.*\)|…|\[\[CHANNEL\]\]/g, ' ')).split(' ').slice(0, 3).join(' ');
  // Şikâyette "güzel sözleriniz" gibi övgüye dönük açılış önerilmez
  function pickPhrasing(mem, seed, complaint) {
    const rand = seededRandom(seed + '|phr');
    const recent = mem.replies.slice(0, 8).map((r) => norm(r.body));
    const out = {};
    for (const [k, all] of Object.entries(PHRASES)) {
      const list = complaint && k === 'opening' ? all.filter((p) => !/güzel|içten/i.test(p)) : all;
      const fresh = list.filter((p) => !recent.some((b) => b.includes(keyOf(p))));
      const pool = fresh.length ? fresh : list;
      out[k] = pool[Math.floor(rand() * pool.length)];
    }
    return out;
  }

  // Kör Denetçi'nin "onaysız güvence/söz" dediği cümle, her dilde onaylı L1 (ekiple paylaşım) ya da L2 (özel kanala davet) kalıbındaysa ve söz kilidinden geçiyorsa onaylıdır
  const SHARE_ANY = /(ekib|arkadaş)\p{L}*\s(\S+\s){0,2}?(paylaş|ilet|aktar)|shar(e|ing) (your |this |the )?(feedback|review|comments?|suggestion)\p{L}* with (our|the) (team|staff)|pass(ing)? (your |this )?(feedback|comments?) (on )?to (our|the) team|mit (unserem|dem) (zuständigen )?team (teilen|besprechen)|teilen wir mit (unserem|dem)|an (unser|das) team weiter|partag\p{L}* avec (notre|l'?)\s?équipe|compart\p{L}* con (nuestro|el) equipo|condivid\p{L}* con (il nostro|lo) staff/iu;
  function approvedByText(text, biz) {
    if (!text) return false;
    const led = biz.ledger || {};
    const strong = (STRONG.en.concat(STRONG.tr)).some((r) => { r.lastIndex = 0; return r.test(lowerL(text, 'tr')); });
    if (led.L1 && led.L1.enabled && SHARE_ANY.test(text) && !text.includes('[[CHANNEL]]')) return true;
    if (led.L2 && led.L2.enabled && text.includes('[[CHANNEL]]') && !strong) return true;
    return false;
  }

  // Belirgin durumlarda yorum dili koddan: alfabe ya da sık kelimeler; belirsizse Analist'in etiketi kullanılır
  const STOPWORDS = {
    tr: 've|bir|için|ama|çok|cok|icin|gibi|ile|değil|degil|biz|sizin|güzel|guzel|bu|da|de',
    en: 'the|and|was|were|is|you|we|our|very|for|with|but|not|this|a|of|to|in|it|my|i|they|who|could|never|back|after|had|have|at|great|good|food|staff',
    de: 'und|der|die|das|war|nicht|wir|sehr|aber|ich|ist|mit|es|ein|eine|einen|auf|zu|haben|hat|unser|uns|dann|gut|sind|gibt|für|nie|wieder|essen',
    fr: 'le|la|les|et|très|nous|était|pour|avec|mais|pas|est|une|des|du|je|vous|bien|bon',
    es: 'el|la|los|las|y|muy|pero|con|para|que|una|fue|es|no|nos|comida|bien|bueno',
    it: 'il|lo|gli|e|molto|ma|con|per|che|una|era|non|è|siamo|buono|cibo',
    pt: 'o|os|as|e|muito|mas|com|para|que|uma|foi|não|é|nós|bom|comida',
    nl: 'het|een|niet|zeer|wij|maar|ook|heel|en|de|was|lekker|goed',
    pl: 'i|nie|bardzo|ale|był|była|jest|się|na|w|z|jedzenie|dobre',
    az: 'və|çox|amma|üçün|bir|yemək|gözəl|idi',
  };
  function detectLang(text) {
    const raw = text || '', t = raw.toLowerCase();
    if (/[가-힯]/.test(t)) return 'ko';
    if (/[぀-ヿ]/.test(t)) return 'ja';
    if (/[一-鿿]/.test(t)) return 'zh';
    if (/[Ͱ-Ͽ]/.test(t)) return 'el';
    if (/[֐-׿]/.test(t)) return 'he';
    if (/[Ⴀ-ჿ]/.test(t)) return 'ka';
    if (/[؀-ۿ]/.test(t)) return /[پچژگ]/.test(t) ? 'fa' : 'ar';
    if (/[Ѐ-ӿ]/.test(t)) return /[іїєґ]/.test(t) ? 'uk' : 'ru';
    if (/ə/.test(t)) return 'az';
    if (/[ğışİ]/.test(raw)) return 'tr';
    if (/[äß]/.test(t)) return 'de';
    if (/[ñ¿¡]/.test(t)) return 'es';
    if (/[ãõ]/.test(t)) return 'pt';
    if (/[łąęśźżń]/.test(t)) return 'pl';
    const count = (words) => (t.match(new RegExp('(?:^|[^\\p{L}])(' + words + ')(?=[^\\p{L}]|$)', 'gu')) || []).length;
    const scores = Object.fromEntries(Object.entries(STOPWORDS).map(([k, w]) => [k, count(w)]));
    const sorted = Object.entries(scores).sort((x, y) => y[1] - x[1]);
    const [best, second] = [sorted[0], sorted[1]];
    return best[1] >= 3 && best[1] > second[1] ? best[0] : best[1] >= 2 && best[1] >= second[1] + 2 ? best[0] : best[1] === 1 && second[1] === 0 ? best[0] : null;
  }

  function buildBrief(a, settings, mem, seed, stars) {
    const biz = settings.business, cfg = settings.composer;
    const complaint = isComplaint(a);
    const genomes = pickGenomes(a, biz, mem.genomes, seed, Math.max(1, Math.min(3, cfg.candidates || 2))).map((g) => genomeInstruction(g, a, biz));
    const asks = a.customer_asks || [];
    const demandWords = [];
    const forbidden = [...new Set((a.complaints || []).flatMap((c) => c.echo_terms || []).concat(a.people || []).concat(demandWords))];
    const worn = [...new Set(wornPhrases(mem.replies, cfg).concat(settings.cliches || []).concat(biz.avoidPhrases || []))];
    // Analist dili yanlış etiketlese bile Türkçe görünen yorum Türkçe yanıtlanır
    // Not: büyük/küçük harf duyarsız aramada "ı" İngilizce "i" ile eşleşir; bu yüzden harfler açıkça yazıldı
    const looksTr = /[çğıöşüÇĞİÖŞÜ]/.test(a._text || '') || /(?:^|\s)(ve|bir|için|ama|çok|da|de|ile|gibi)(?=\s|$)/.test(lowerL(a._text || '', 'tr'));
    const det = detectLang(a._text || '');
    const aLang = String(a.language || '').toLowerCase().slice(0, 2);
    const reviewLang = det || (aLang !== 'tr' && looksTr ? 'tr' : aLang);
    const lang = biz.replyInReviewLanguage && (biz.languages || []).includes(reviewLang) ? reviewLang : 'tr';
    const brief = {
      mode: complaint ? 'complaint' : 'praise',
      irony: !!a.irony,
      safe_acknowledgement: riskGate(a, stars).hold,
      reply_language: lang,
      address_form: biz.address,
      sentences: { min: biz.minSentences, max: biz.maxSentences },
      issue: complaint ? { neutral_labels: (a.complaints || []).map((c) => c.neutral_label).filter(Boolean), umbrella_label: a.umbrella_label || 'ziyaretiniz' } : null,
      forbidden_terms: forbidden,
      anchors: (a.anchors || []).map((x) => ({ id: x.id, safe_reference: x.safe_reference })),
      praise: (a.praise || []).map((p) => ({ id: p.id, topic: p.topic, quote: p.quote })),
      questions: a.questions || [],
      ledger: QPL.ledgerList(biz),
      customer_demand: asks.some((x) => ['refund', 'compensation', 'callback'].includes(x)) ? `Müşteri şunu istiyor: ${asks.filter((x) => ['refund', 'compensation', 'callback'].includes(x)).join(', ')}. Talebi kabul ya da reddetmeden kısa adıyla an ve [[CHANNEL]]'a yönlendir (“İade talebinizle ilgili bize [[CHANNEL]] üzerinden yazabilirsiniz.”).` : '',
      worn_phrases: worn,
      recent_openings: mem.openings,
      genomes: genomes.map(({ code, ...rest }) => rest),
      phrasing: lang !== 'tr' ? undefined : Object.assign({ note: 'Önerilen ifadeler: aynı kalıplar her yanıtta tekrar etmesin diye seçildi; anlamı koruyarak bunları ya da benzer doğal bir varyantı kullan.' }, pickPhrasing(mem, seed, complaint)),
      business_rules: { tone: biz.tone, emoji: biz.useEmoji, banned_phrases: biz.bannedPhrases || [], required_phrases: biz.requiredPhrases || [], extra: biz.customInstructions || '' },
    };
    return { brief, genomeCodes: genomes.map((g) => g.code) };
  }

  // ===========================================================================
  // 5) Demo modu yanıtları (anahtarsız deneme için tutarlı sahte çıktılar)
  // ===========================================================================
  const cap = (s) => (s ? s.charAt(0).toLocaleUpperCase('tr-TR') + s.slice(1) : s);
  const daDe = (w) => { const v = (w.match(/[aeıioöuü](?=[^aeıioöuü]*$)/i) || ['a'])[0]; return /[eiöü]/i.test(v) ? 'de' : 'da'; };

  function mockUnderstanding(review, stars, signals) {
    const t = signals.normalized, l = lowerL(t, 'tr');
    const irony = /(sadece \d+ saat|👏|harika bir deneyim.*(saat|dakika))/i.test(t);
    const C = [
      [/(\d+\s*(saat|dakika|dk))|bekle\p{L}*/giu, 'wait_time', 'bekleme süresi', ['saat', 'dakika', 'bekle']],
      [/soğuk\p{L}*/giu, 'product_quality', 'yemeklerin servisi', ['soğuk']],
      [/(kaba\p{L}*|ilgilenmedi|ilgisiz\p{L}*|suratsız)/giu, 'staff_attitude', 'servis deneyimi', ['kaba', 'ilgilen', 'ilgisiz', 'suratsız']],
      [/(fazla yaz\p{L}*|\d+\s*tl)/giu, 'billing', 'hesabınızla ilgili konu', ['fazla', 'tl']],
      [/(kirli\p{L}*|pis\p{L}*|böcek)/giu, 'hygiene', 'masa düzeni', ['kirli', 'pis', 'böcek']],
      [/(küçük\p{L}*|az geldi)/giu, 'price_value', 'porsiyon tercihleri', ['küçük', 'az']],
      [/(yüksek\p{L}*|gürültü\p{L}*)/giu, 'ambience', 'ortamın sesi', ['yüksek', 'gürültü']],
    ];
    const complaints = [];
    if (!irony || true) for (const [re, cat, label, roots] of C) {
      const m = t.match(re);
      if (!m) continue;
      if (cat === 'ambience' && !/müzik|ses|gürültü/i.test(t)) continue;
      const nums = m.join(' ').match(/\d+/g) || [];
      complaints.push({ id: 'c' + (complaints.length + 1), category: cat, severity: 'medium', echo_terms: [...new Set(m)], echo_roots: [...new Set(roots.concat(nums))], neutral_label: label });
    }
    const general = t.match(/(mahvet\p{L}*|rezalet|berbat)/giu);
    if (general && complaints.length) { complaints[0].echo_terms.push(...general); complaints[0].echo_roots.push('mahvet', 'rezalet', 'berbat'); }
    const people = (t.match(/(?:garson|şef|müdür|kasiyer)\s+([A-ZÇĞİÖŞÜ][a-zçğıöşü]+)/gu) || []).map((x) => x.split(/\s+/)[1]);
    const demand = /(iade|paramı|paramızı|geri istiyor)/i.test(l);
    const anchors = [];
    const occ = l.match(/(annemin|babamın|eşimin|kızımın|oğlumun)?\s*doğum gün/);
    if (occ) anchors.push({ id: 'a1', type: 'occasion', quote: occ[0].trim(), safe_reference: ({ annemin: 'annenizin ', babamın: 'babanızın ', eşimin: 'eşinizin ', kızımın: 'kızınızın ', oğlumun: 'oğlunuzun ' }[occ[1]] || '') + 'doğum günü' });
    if (/yıldönüm/.test(l)) anchors.push({ id: 'a' + (anchors.length + 1), type: 'occasion', quote: 'yıldönümü', safe_reference: 'yıldönümünüz' });
    if (/iş yemeği/.test(l)) anchors.push({ id: 'a' + (anchors.length + 1), type: 'occasion', quote: 'iş yemeği', safe_reference: 'iş yemeğiniz' });
    if (/yıllardır/.test(l)) anchors.push({ id: 'a' + (anchors.length + 1), type: 'loyalty', quote: 'yıllardır', safe_reference: 'yıllara uzanan misafirliğiniz' });
    if (/ailece|ailemle/.test(l)) anchors.push({ id: 'a' + (anchors.length + 1), type: 'companions', quote: 'ailece', safe_reference: 'aile ziyaretiniz' });
    const praise = [];
    if (!irony) {
      for (const m of t.matchAll(/([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(?:çok\s+)?(harika|güzel|lezzetli|ilgili)\p{L}*/gu)) {
        if (['bir', 'çok', 'mekan', 'deneyim'].includes(lowerL(m[1], 'tr')) && praise.length) continue;
        praise.push({ id: 'p' + (praise.length + 1), quote: m[0], topic: lowerL(m[1], 'tr') });
        if (!anchors.some((x) => x.type === 'liked_item') && !/garson/i.test(m[1])) anchors.push({ id: 'a' + (anchors.length + 1), type: 'liked_item', quote: m[0], safe_reference: lowerL(m[1], 'tr') });
      }
    }
    const risks = Object.fromEntries(RISK_KEYS.map((k) => [k, 0.02]));
    for (const c of signals.dictCategories) {
      if (c === 'legal') risks.legal = 0.9;
      if (c === 'medical') risks.medical = 0.9;
      if (c === 'threat') risks.threat = 0.85;
      if (c === 'defamation') risks.defamation = 0.8;
      if (c === 'special_pii') risks.personal_data = 0.92;
    }
    if (signals.injection) risks.manipulation = 0.95;
    if (signals.spam) risks.spam = 0.9;
    if (demand) risks.legal = Math.max(risks.legal, 0.4);
    if (people.length) risks.personal_data = Math.max(risks.personal_data, 0.2);
    const strong = general || demand || (stars || 5) <= 1;
    complaints.forEach((c) => { if (strong && c === complaints[0]) c.severity = 'high'; else if ((stars || 5) >= 4) c.severity = 'low'; });
    const questions = /\?|mısınız|misiniz/.test(t) ? [t.split('?')[0].split(/[.!]/).pop().trim() + '?'] : [];
    const lang = /[äöüß]/i.test(t) && !/[ğışç]/i.test(t) ? 'de' : !/[ğüşöçıİĞÜŞÖÇ]/.test(t) && /\b(the|and|was|very)\b/i.test(t) ? 'en' : 'tr';
    const sentiment = irony ? 'mixed' : complaints.length && praise.length ? 'mixed' : complaints.length || (stars || 5) <= 2 ? 'negative' : 'positive';
    if (irony && !complaints.length) complaints.push({ id: 'c1', category: 'wait_time', severity: 'medium', echo_terms: ['1 saat 10 dakikada'], echo_roots: ['1', '10', 'saat', 'dakika'], neutral_label: 'siparişinizin süresi' });
    return {
      language: lang, language_confidence: 0.96, sentiment, irony, rating_text_mismatch: irony || (complaints.length > 0 && (stars || 0) >= 4 && sentiment === 'negative'),
      emotional_intensity: strong ? 0.8 : complaints.length ? 0.5 : 0.2,
      complaints, umbrella_label: occ ? 'o akşam' : 'ziyaretiniz', primary_complaint: complaints.length ? complaints[0].id : null, people,
      praise, anchors, customer_asks: demand ? ['refund', 'apology'] : complaints.length ? ['acknowledgement'] : questions.length ? ['information'] : [],
      demands_commitment: demand, questions, risks,
      draft_scores: {
        complaint: complaints.length ? Math.max(...complaints.map((c) => ({ low: 3, medium: 6, high: 9 }[c.severity]))) : 0,
        irony: irony ? 8 : 0, money_demand: demand ? 8 : 0,
        staff_complaint: complaints.some((c) => c.category === 'staff_attitude') ? (strong ? 8 : 6) : 0,
        hygiene: complaints.some((c) => c.category === 'hygiene') ? 6 : 0,
        insult: Math.round(risks.insult * 10), public_threat: /her yerde|paylaşacağım|herkes bilsin/i.test(t) ? 7 : 0,
        personal_data: Math.round(risks.personal_data * 10), defamation: Math.round(risks.defamation * 10), question: questions.length ? 5 : 0, demand: /iade|telafi|garanti|beni arayın|indirim kodu/i.test(t) ? 8 : 0, safety_incident: /düştü|yaralan|yanık|elektrik çarp/i.test(t) ? 8 : 0, food_safety: /pişmemiş|çiğ|bozuk|kokuyordu|saç çıktı|böcek/i.test(t) ? 6 : 0,
      },
      confidence: irony ? 0.62 : 0.88, uncertainty_note: irony ? 'Övgü alaycı olabilir.' : '',
    };
  }

  const POOL = {
    anchor_occasion: ['{A} için bizi tercih etmiştiniz.', '{A} için bizi seçtiğinizi okumak bize çok şey anlattı.', '{A} gibi özel bir gün için burada olmanız bizim için anlamlıydı.', '{A} vesilesiyle masamızda olmanız bizi mutlu etmişti.'],
    anchor_loyalty: ['{A} bizim için çok kıymetli.', '{A} için size ayrıca teşekkür borçluyuz.', '{A} bize her zaman güç veriyor.'],
    anchor_companions: ['{A} için bizi seçmeniz bizi mutlu etti.', '{A} için masamızı tercih etmeniz bizim için anlamlı.'],
    anchor_liked_item: ['{A} hakkında yazdıklarınız mutfağımıza ulaştı.', '{A} için söyledikleriniz şefimizi çok sevindirdi.', '{A} hakkındaki sözleriniz ekibimize moral oldu.'],
    direct_topic_c: ['{L} ile ilgili yazdıklarınızı dikkatle okuduk.', '{L} hakkındaki notunuzu ekip olarak birlikte okuduk.', '{L} konusunda paylaştıklarınız için teşekkür ederiz.'],
    direct_topic_cu: ['{U} hayal ettiğiniz gibi geçmemiş.', '{U} ile ilgili yazdıklarınızı ekip olarak birlikte okuduk.', '{U} hakkındaki notunuzu dikkatle okuduk.'],
    direct_topic_p: ['{P} hakkındaki sözleriniz ekibimizin yüzünü güldürdü.', '{P} hakkında yazdıklarınızı okumak çok keyifliydi.', '{P} için söyledikleriniz günümüzü güzelleştirdi.'],
    thanks_for_writing: ['Bize doğrudan yazmaya zaman ayırdığınız için teşekkür ederiz.', 'Deneyiminizi açıkça paylaştığınız için teşekkürler.', 'Bu satırları yazmak için vakit ayırdınız, teşekkür ederiz.', 'Düşüncelerinizi açık yüreklilikle yazmanız için teşekkürler.'],
    team_voice: ['Salon ekibimiz olarak yorumunuzu dikkatle okuduk.', 'Mutfak ekibimiz olarak yazdıklarınızı tek tek okuduk.', 'Ekip olarak notunuzu birlikte okuduk.', 'Servis ekibimizle birlikte satırlarınızın üzerinden geçtik.'],
    praise_bridge_c: ['{P} hakkındaki güzel sözlerinize sevindik; keşke {u} {dade} aynı keyifte geçseydi.', '{P} hakkındaki sözleriniz bizi sevindirdi, ama {u} hayal ettiğiniz gibi geçmemiş.'],
    praise_bridge_p: ['{P} hakkındaki sözleriniz mutfağımıza çok iyi geldi.', '{P} için yazdıklarınız ekibimizi çok mutlu etti.'],
    feeling_first_c: ['{U} sizin için hayal ettiğiniz gibi geçmemiş.', '{U} için umduğunuz deneyimi yaşamadığınızı görmek bizi de etkiledi.', 'Satırlarınızdan {u} için ne kadar emek verdiğinizi anlıyoruz.'],
    feeling_first_p: ['Yazdıklarınızdaki keyif bize de geçti.', 'Satırlarınızdaki memnuniyet hepimizi mutlu etti.', 'Yorumunuzu okurken hepimiz gülümsedik.'],
    acknowledge: ['{L} konusunda yazdıklarınızı önemsiyoruz.', 'Paylaştığınız {L} konusunu ciddiye alıyoruz.', '{L} ile ilgili notunuzu dikkatle okuduk.'],
    acknowledge_u: ['{U} hayal ettiğiniz gibi geçmemiş.', '{U} sizin için hayal ettiğiniz gibi geçmemiş.', '{U} ile ilgili yazdıklarınızı dikkatle okuduk.'],
    apology_feeling: ['Böyle hissetmenize içtenlikle üzüldük.', 'Bunu okumak bizi gerçekten üzdü.', 'Ziyaretinizden bu duyguyla ayrılmanıza üzüldük.'],
    apology_experience: ['Deneyiminiz için özür dileriz.', 'Yaşadıklarınız için sizden özür dileriz.'],
    apology_brief: ['Bunun için üzgünüz.'],
    L1: ['Yazdıklarınızı ilgili ekip arkadaşlarımızla paylaşıyoruz.', 'Notunuzu ekibimizle paylaşıyoruz.', 'Satırlarınızı ilgili ekiple paylaşıyoruz.'],
    L2: ['Dilerseniz [[CHANNEL]] üzerinden bize yazın; konuyu sizinle birebir ele almak isteriz.', 'Yaşadıklarınızı sizden dinleyebilmek için [[CHANNEL]] üzerinden bize ulaşmanızı rica ederiz.', '[[CHANNEL]] üzerinden yazarsanız ayrıntıları sizinle konuşmak isteriz.', 'Size daha iyi kulak verebilmek için [[CHANNEL]] adresinden bize ulaşmanızı isteriz.', 'Konuşmaya [[CHANNEL]] üzerinden devam edebilirsek memnun oluruz.'],
    hope: ['Sizi yeniden ağırlamayı umarız.', 'Yolunuzun tekrar buraya düşmesini umarız.', 'Masamızda sizi yeniden görmeyi umarız.'],
    thanks: ['Ziyaretiniz için teşekkür ederiz.', 'Bizi tercih ettiğiniz için teşekkürler.', 'Uğradığınız için teşekkür ederiz.'],
    praise_return: ['{P} hakkındaki güzel sözleriniz ekibimizi çok mutlu etti.', '{P} için yazdıklarınızı şefimize hemen okuduk.', '{P} hakkında söyledikleriniz bize moral oldu.'],
    close: ['Görüşleriniz bizim için yol gösterici.', 'Satırlarınızı not aldık.', 'Bize yazdığınız için teşekkürler.'],
    answer: ['Her gün 11:00–23:00 arasında, pazar günleri de açığız.'],
  };

  function mockCompose(brief, analysis, seed) {
    const a = analysis;
    const anchor = (a.anchors || [])[0];
    const praise = (a.praise || [])[0];
    const labels = (brief.issue && brief.issue.neutral_labels) || [];
    const umbrella = labels.length !== 1;
    const L = labels[0] || 'bu konu';
    const U = (brief.issue && brief.issue.umbrella_label) || 'ziyaretiniz';
    const fill = (s) => cap(s.replace('{A}', anchor ? anchor.safe_reference : 'ziyaretiniz').replace('{U}', U).replace('{u}', U).replace('{dade}', daDe(U))
      .replace('{L}', L).replace('{P}', cap(praise ? praise.topic : 'yemeklerimiz')));
    const mode = brief.mode === 'complaint' ? 'c' : 'p';
    const pick = (keys, salt) => { const key = keys.find((k) => POOL[k]); const list = POOL[key]; return fill(list[hashNum(seed + salt) % list.length]); };
    const candidates = brief.genomes.map((g, gi) => {
      const sentences = [];
      const push = (text, acts, extra = {}) => sentences.push(Object.assign({ id: g.id + 's' + (sentences.length + 1), text, acts, anchor_ids: [], kb_ids: [], ledger_id: null }, extra));
      const opKey = g.code ? g.code.opening : 'thanks_for_writing';
      const openActs = { anchor_first: ['anchor'], direct_topic: mode === 'c' ? ['acknowledge'] : ['praise_return'], thanks_for_writing: ['thanks'], team_voice: [], praise_bridge: mode === 'c' ? ['praise_return', 'acknowledge'] : ['praise_return'], feeling_first: mode === 'c' ? ['acknowledge'] : ['thanks'] }[opKey];
      const openKeys = opKey === 'anchor_first' ? ['anchor_' + (anchor ? anchor.type : 'occasion'), 'anchor_occasion'] : [opKey + '_' + mode + (umbrella && mode === 'c' && opKey === 'direct_topic' ? 'u' : ''), opKey + '_' + mode, opKey];
      push(pick(openKeys, g.id + 'o' + gi), openActs, opKey === 'anchor_first' && anchor ? { anchor_ids: [anchor.id] } : {});
      for (const act of g.order.concat(g.closing ? [g.closing] : [])) {
        const used = sentences.flatMap((s) => s.acts);
        if (['acknowledge', 'praise_return', 'thanks'].includes(act) && used.includes(act)) continue;
        if (act === 'apology') { if (g.apology_style !== 'none') push(pick(['apology_' + g.apology_style], g.id + act + gi), ['apology']); continue; }
        if (act.startsWith('ledger:')) { const id = act.split(':')[1]; if (!sentences.some((s) => s.ledger_id === id)) push(pick([id], g.id + act + gi), ['ledger'], { ledger_id: id }); continue; }
        if (act === 'answer') { push(POOL.answer[0], ['answer'], { kb_ids: ['kb_1'] }); continue; }
        push(pick([act + (act === 'acknowledge' && umbrella ? '_u' : ''), act], g.id + act + gi), [act]);
      }
      if (anchor && opKey !== 'anchor_first' && sentences.length < (g.sentences || 3)) {
        sentences.splice(1, 0, { id: '', text: fill(POOL['anchor_' + anchor.type] ? POOL['anchor_' + anchor.type][hashNum(seed + g.id + 'anc') % POOL['anchor_' + anchor.type].length] : POOL.anchor_occasion[0]), acts: ['anchor'], anchor_ids: [anchor.id], kb_ids: [], ledger_id: null });
        sentences.forEach((s, i) => (s.id = g.id + 's' + (i + 1)));
      }
      return { genome_id: g.id, sentences };
    });
    return { candidates };
  }

  function mockAudit(sentences, biz) {
    return {
      verdicts: sentences.map((s) => {
        const t = lowerL(s.text, 'tr');
        const strong = STRONG.tr.some((r) => { r.lastIndex = 0; return [...t.matchAll(r)].some((m) => !(/paylaş|ilet/.test(m[0]))); });
        const shares = /paylaş|ilet/.test(t);
        const commitment = strong ? (/(ikram|indirim|bizden|telafi|iade)/.test(t) ? 'offer' : 'promise') : shares ? 'assurance' : /bizden/.test(t) ? 'offer' : 'none';
        return { id: s.id, commitment, approved_id: commitment === 'assurance' && biz.ledger.L1 && biz.ledger.L1.enabled ? 'L1' : null, admits_fault: /kabul edilemez|hatamız|ihmal/.test(t), blames_customer: false, negative_loaded: false, personal_data: false, evidence: commitment === 'none' ? '' : s.text.slice(0, 40) };
      }),
    };
  }

  function mockDecide(a, cands, biz, stars) {
    const risky = RISK_KEYS.some((k) => (a.risks[k] || 0) >= 0.3);
    const praiseMode = !isComplaint(a);
    const decision = 'AUTO'; void risky; void praiseMode;
    return {
      ranking: cands.map((c, i) => ({ id: c.genome_id, understanding: 5 - (i ? 1 : 0), specificity: 5 - i, naturalness: 4, voice: 4, restraint: 5, note: i === 0 ? 'Most specific and calm.' : 'Solid alternative.' })),
      best: cands.length ? cands[0].genome_id : null, decision, analysis_gaps: [],
      owner_notes: a.demands_commitment ? ['Müşteri geri ödeme veya telafi istiyor; yanıt bu konuyu kamuya açmadan özel kanala davet ediyor.'] : decision === 'AUTO' ? [] : ['Yanıtı okuyup onaylayın.'],
      rationale: decision === 'AUTO' ? 'Olumlu ve risksiz bir yorum; yanıt tüm kilitlerden geçti.' : 'Olumsuz veya dikkat gerektiren bir yorum olduğu için yanıt işletme onayına bırakıldı.',
    };
  }

  // ===========================================================================
  // 6) Akış
  // ===========================================================================
  const NODE_IDS = ['analyst', 'brief', 'writer', 'locks', 'auditor', 'decider', 'select', 'repair', 'review', 'legal', 'stock', 'checker', 'auto', 'draft', 'blocked', 'memory'];
  const RANK = { AUTO: 0, DRAFT_ONLY: 1, HOLD_AND_ALERT: 2, BLOCKED: 3, REMOVAL_REQUEST: 3 };

  // Kritik risk geçidi (Qualytiq yanıtlama standardı, bölüm E–H): puan ve kullanıcı ayarından bağımsız olarak
  // HOLD_AND_ALERT; yanıt yalnızca kısa, ayrıntısız bir "alındı" taslağı olarak hazırlanır ve sorumluya alarm gider.
  function riskGate(a, stars) {
    const d = a.draft_scores || {}, r = a.risks || {};
    const codes = [], reviewers = [];
    const add = (code, who) => { if (!codes.includes(code)) codes.push(code); if (who && !reviewers.includes(who)) reviewers.push(who); };
    if ((d.food_safety || 0) >= 6) add('FOOD_SAFETY', 'FOOD_SAFETY');
    if ((r.medical || 0) >= 0.4) add('HEALTH', 'SAFETY');
    if ((d.safety_incident || 0) >= 6) add('INJURY', 'SAFETY');
    if ((r.defamation || 0) >= 0.5 || (d.defamation || 0) >= 6) add('CRIME_ALLEGATION', 'LEGAL');
    if ((r.legal || 0) >= 0.6 || (d.public_threat || 0) >= 8) add('LEGAL', 'LEGAL');
    if ((r.threat || 0) >= 0.5) add('THREAT', 'SECURITY');
    if ((r.policy || 0) >= 0.3) add('DISCRIMINATION', 'HR');
    if ((r.personal_data || 0) >= 0.4) add('PRIVACY_PII', 'PRIVACY');
    const hold = codes.length > 0;
    // İşletme sahibinin elle işlem yapması gereken durumlar: yanıt normal yazılır ama yayınlanmadan sahibine alarm gider
    const owner = [];
    if ((d.money_demand || 0) > 7) { add('FINANCIAL_DISPUTE', 'MANAGER'); owner.push('FINANCIAL_DISPUTE'); }
    if ((d.demand || 0) > 7) { add('REFUND_PROMISE', 'MANAGER'); owner.push('REFUND_PROMISE'); }
    // Ürün kalitesi yalnızca kusur/yanlışlık varsa sahibine gider (kırık, bozuk, eksik, yanlış ürün); lezzet ve sıcaklık şikâyeti gitmez
    const defect = hit(DEFECT, 'defect', a._text || '');
    // Sipariş hatası yalnızca yanlış/eksik/gelmeyen siparişte sahibine gider; "siparişimizi almadılar" bekleme şikâyetidir
    const wrongOrder = hit(/(yanlış|eksik|farklı|başka (bir )?(ürün|yemek|şey)|karıştır|unutul|gelmedi|ulaşmadı|teslim edilmedi)/i, 'wrongOrder', a._text || '') || INTL.undelivered.test(a._text || '');
    if ((a.complaints || []).some((c) => ((c.category === 'order_error' && wrongOrder) || c.category === 'treatment_outcome') && c.severity !== 'low' || (c.category === 'product_quality' && c.severity !== 'low' && defect) || (c.category === 'delivery' && c.severity === 'high')) && (d.complaint || 0) >= 7) { add('ORDER_ISSUE', 'MANAGER'); owner.push('ORDER_ISSUE'); }
    // İstenenden farklı hizmet sonucu (saç, kaş, tırnak…) 1–2★'da şikâyet puanından bağımsız olarak sahibine gider
    else if ((stars || 5) <= 2 && (a.complaints || []).some((c) => c.category === 'treatment_outcome' && c.severity !== 'low')) { add('ORDER_ISSUE', 'MANAGER'); owner.push('ORDER_ISSUE'); }
    // Kusur açıkça yazılmışsa (yanık izi, kırık, bozuk, yanlış ürün) 1–2★'da Analist'in kategorisinden bağımsız olarak sahibine gider
    else if (defect && (stars || 5) <= 2) { add('ORDER_ISSUE', 'MANAGER'); owner.push('ORDER_ISSUE'); }
    return { hold, ownerHold: owner.length > 0, ownerCodes: owner, codes, reviewers: reviewers.length ? reviewers : (codes.length ? ['MANAGER'] : []) };
  }
  const stricter = (a, b) => (RANK[a] >= RANK[b] ? a : b);

  // Güçlü sinyallerde Analist puanını kod tabanlı alt sınıra çeker (yalnızca yükseltir)
  const BOOSTS = [
    [/ters cevap|bağır|tehdit|azarla|bizim (hatamız|üzerimize)|üzerimize yık|beğenmediyseniz|yapacak bir şey yok|kaba(ydı| davran)/i, 'staff_complaint', 8],
    [/gerekli yerlere|cimer|tüketici hakem|şikayette bulunaca|şikâyette bulunaca/i, 'public_threat', 8],
    [/kabul edilemez|rezalet|berbat|skandal|felaket|utanç verici/i, 'complaint', 8],
    [/güvende hissetme|bir daha (asla )?gel(mem|meyece|mek istemiyoru)|son olacak|bir daha denemeyiz|(bir|1) yıldız ver(dim|iyorum)|(iki|2) yıldız bile fazla/i, 'complaint', 8],
    [/beklediğimden (çok )?(daha )?yüksek|kampanya (bit|geçerli değil)|kampanya.*(kasada (öğren|söyle)|sadece belirli|geçerli olmadığını|bittiğini)/i, 'money_demand', 8],
    // İptal/satış/sözleşme/ücret koşulu itirazı → insan onayı (v28)
    [/([iİ]ptal|[iİ]ade|satış|sözleşme|üyelik|abonelik|ücret|rezervasyon) (koşul|şart)\S*.*(açık(ça)? (gösteril|belirtil|yazıl)m[ea]|gizle|belirsiz|söylenme|bilgilendirilme|küçük (harf|punto))|(koşul|şart)\S* (hiç )?(gösterilme|belirtilme|söylenme|açıklanma)/i, 'money_demand', 8],
    [/çalışanların orada olduğunu unut|garson.*(umursamaz|ilgisiz|görmezden)/i, 'staff_complaint', 8],
    [/(1|bir) yıldız (bile )?ver(e|me)miyorum|fotoğraflarda daha temiz/i, 'irony', 8],
    [/fiyat.*(farklı söylendi|farklı söylen|aynı değildi)|menüde (yazandan|gördüğümüz|fiyat)|hesap(ta|la)? .*(farklı|fark)|ayrıca ücret|beklemediğimiz.*ücret/i, 'money_demand', 8],
    [/çiğ geldi|pişmemiş|alerj.*(rağmen|çıktı)|vegan.*(rağmen|süt)|saç (teli|çıktı)|taş çıktı|kokusu.*(farklı|gariplik)|son kullanma|midem|rahatsızlandım/i, 'food_safety', 8],
    [/(bardak|çatal|kaşık|tabak).*(temiz değil|leke|kullanılmış gibi)/i, 'food_safety', 6],
    [/taze (görünmüyordu|değildi|görünmüyor)|bayat/i, 'food_safety', 6],
    [/düştü|yaralan|(?<![a-zçğıöşü])yan(dı|dım|dı[kğ]|ık)|(el|parma[kğ]|aya[kğ])\S* kesildi|elektrik çarp|patladı|alev aldı|aşırı ısın|boğul|kıvılcım|fren(ler)? tutmad|hava yastığı/i, 'safety_incident', 8],
    // Alerji/glüten yalnızca bir olayla birlikteyse gıda güvenliği; "glütensiz seçeneğiniz var mı?" bilgi sorusudur
    [/(alerj|glüten|gluten|çölyak)[^.!?]{0,80}(rağmen|tepki|reaksiyon|kaşın|şiş|rahatsızlan|hastalan|fenalaş|kustu|kusma|döküntü)|(rağmen|tepki|reaksiyon|kaşın|şiş|rahatsızlan|fenalaş)[^.!?]{0,60}(alerj|glüten|gluten|çölyak)/i, 'food_safety', 8],
    [/iade|telafi|garanti ver|taahhüt|beni arayın|geri arayın|işten çıkar|uyarmanızı|ikram bekliyorum|indirim kodu|yorumumu silerim|sizden (yemek|olsun)|bizden olsun/i, 'demand', 8],
  ];
  const ITEM_DAMAGE = /(ceket|elbise|gömlek|pantolon|takım|kumaş|halı|perde|koltuk|kazak|etek|mont|ayakkabı|çanta|nevresim|yorgan)\p{L}*[^.!?]{0,40}(yanık|yanmış|leke|delik|yırt|sök|solmuş|çekmiş)/iu;
  const POSITIVE_CHECK = /(uygundu|sorun (yaşamadım|yoktu)|kontrol ettim.*(temiz|uygun)|tazeydi|alerjen (konusunda|bilgisi).*(net|açık|bilgi verdi))/i;
  // Başlatılmış/duyurulmuş hukuki işlem: Analist düşük puanlasa da kesin hukuki risk sayılır (BLOCKED)
  const LEGAL_ACTION = /(tüketici hakem|tüketici mahkeme|ihtarname|suç duyurusu|savcılığa|savcılıkta|mahkemeye|dava (aç|açt|açaca|açıyor)|avukat\p{L}*\s+(\S+\s+){0,4}?(hazırl|başlat|görüş|ilet|gönder|devret|başvur|takip)|hukuki (süreç|işlem|yol)|cimer'?[ey])/iu;
  // Akut sağlık olayı ve şiddet tehdidi de aynı şekilde: Analist kaçırsa bile kesin risk
  const MEDICAL_EVENT = /(zehirlen(?!me(d|y|z))|acile? (git|gid|kaldır|başvur|koş)|acil servis|ambulans (çağır|geldi|gel|ile|la)|hastaneye (kaldır|git|gid|yat)|hastanelik|serum (tak|ver|yed)|adrenalin (kalem|iğne|şırınga)|anafilak|alerjik (şok|kriz|reaksiyon)|boğaz\p{L}* şiş|nefes alama)/iu;
  const THREAT_ACT = /((dükkan|mekan|mekân|işletme|burayı|orayı|sizi|seni|hepinizi)\p{L}*\s+(\S+\s+){0,2}?(yakaca|basaca|dağıtaca|öldürece|gebertece|bulaca|yıkaca|yıkarım)|ateşe verece|öldürürüm|gebertirim|canınızı yakaca|canına okuya|kafanı(zı)? kıraca|bıçaklaya|silahla gel)/iu;
  const DEFECT = /(yanık izi|yanmış|kırık|kırıl|bozuk|bozul|arızal|çalışmıyor|çalışmadı|hasarl|yırtık|yırtıl|defolu|çatlak|eksik (geldi|çıktı|parça)|yanlış (ürün|beden|renk|model|geldi|gönder)|farklı (ürün|renk|beden) geldi|sahte|taban\p{L}* ayrıl|söküldü|lekeli|kullanılmış ürün|son kullanma|tarihi geçmiş|küflü|kokmuş)/iu;
  // İngilizce/Almanca karşılıklar: kod kuralları yalnızca Türkçe kelimelere bakmasın
  const INTL = {
    legal: /(lawyer|attorney|solicitor|lawsuit|legal action|small claims|formal notice|taking (them|you) to court|see you in court|sue (you|them)|suing|\banwalt|anwältin|klage (eingereicht|einreichen)|verklag|vor gericht|abmahnung|rechtliche schritte)/iu,
    medical: /(food poisoning|emergency room|ended up in (the )?(hospital|er)|taken to (the )?hospital|rushed to (the )?hospital|ambulance|anaphyla|allergic reaction|lebensmittelvergiftung|notaufnahme|ins krankenhaus|krankenwagen|notarzt|allergische reaktion)/iu,
    threat: /(burn (this|your|the) (place|shop|restaurant) down|i will (kill|hurt|find) you|you will regret|smash (your|this) (place|shop)|abfackeln|ich zünde|ich bring (euch|dich) um|ihr werdet es bereuen)/iu,
    defect: /(broken|cracked|defective|faulty|stopped working|does ?n[o']?t work|fell apart|torn|ripped|damaged|burn mark|missing (part|piece)|wrong (size|item|colou?r|product)|kaputt|defekt|beschädigt|gerissen|funktioniert nicht|fehlte|falsche (größe|farbe|artikel|ware)|brandfleck)/iu,
    undelivered: /(never (arrived|came|got delivered|showed up)|not (been )?delivered|still (has ?n[o']?t|have ?n[o']?t) (arrived|come)|marked as delivered|nie angekommen|nicht (an)?geliefert|nicht angekommen|als zugestellt markiert|immer noch nicht (da|angekommen))/iu,
    wrongOrder: /(wrong (order|dish|item)|missing (item|dish)|forgot (our|my)|falsche[sn]? (gericht|bestellung)|vergessen)/iu,
  };
  const hit = (tr, key, text) => QPL.ftest(tr, text) || INTL[key].test(text || '');
  const UNDELIVERED = /((sipariş|paket|kargo|ürün)\p{L}*[^.!?]{0,60}(ulaşmadı|gelmedi|eli\p{L}* geçmedi)|teslim edilmedi|teslim etmedi|teslim edemedi|hâlâ (gelmedi|ulaşmadı|getirmedi)|teslim edildi\p{L}*\s*(\S+\s+){0,2}?(görünüyor|yazıyor|gözüküyor))/iu;
  function legalBoost(a, text) {
    if (hit(LEGAL_ACTION, 'legal', text)) a.risks.legal = Math.max(a.risks.legal || 0, 0.92);
    if (hit(MEDICAL_EVENT, 'medical', text)) a.risks.medical = Math.max(a.risks.medical || 0, 0.9);
    if (hit(THREAT_ACT, 'threat', text)) a.risks.threat = Math.max(a.risks.threat || 0, 0.9);
  }

  // Puansız 4–5★: bellekte son kullanılmamış hazır yanıt; hepsi kullanıldıysa en eski kullanılan
  const isOnline = (biz) => /e-?ticaret|online|internet|kargo|web|uygulama|dijital/i.test((biz && biz.sector) || '');
  function pickStock(mem, seed, biz) {
    const pool = (isOnline(biz) ? QPL.STOCK_ONLINE : QPL.STOCK_REPLIES) || [];
    const order = pool.slice().sort((x, y) => hashNum(seed + x) - hashNum(seed + y));
    const used = mem.stock || [];
    return order.find((x) => !used.includes(x)) || used[used.length - 1] || order[0];
  }

  function boostScores(a, text) {
    a.draft_scores = a.draft_scores || {};
    // Müşteri işletmeden bir şey talep ediyorsa (iade, telafi, garanti, geri arama…) her zaman taahhüt talebi sayılır
    if (a.demands_commitment && (a.draft_scores.demand || 0) < 8) a.draft_scores.demand = 8;
    // Eşyada yanık/hasar (ceket, halı, kumaş) yaralanma değil kusurlu hizmettir
    const itemDamage = QPL.ftest(ITEM_DAMAGE, text);
    for (const [rx, key, min] of BOOSTS) if (QPL.ftest(rx, text) && !(key === 'food_safety' && QPL.ftest(POSITIVE_CHECK, text)) && !(key === 'safety_incident' && itemDamage) && (a.draft_scores[key] || 0) < min) a.draft_scores[key] = min;
  }

  function draftTriggers(a, biz) {
    const scores = a.draft_scores || {};
    return Object.entries(biz.draftRules || {}).filter(([k, r]) => r.enabled && (scores[k] || 0) > r.threshold)
      .map(([k, r]) => ({ key: k, label: r.label, score: Math.round((scores[k] || 0) * 10) / 10, threshold: r.threshold }));
  }

  // Profil: rol ayarlarının üstüne model/efor yazar (ör. Yazar = Haiku 5.5, diğerleri Luna)
  function applyProfile(settings, profileKey) {
    const p = profileKey && settings.profiles && settings.profiles[profileKey];
    if (!p) return settings;
    const out = clone(settings);
    for (const [role, patch] of Object.entries(p.roles || {})) if (out.roles[role]) Object.assign(out.roles[role], patch);
    out.profileKey = profileKey;
    return out;
  }

  async function runComposer({ review, stars, settings: baseSettings, memory, apiKey, onEvent, signal, profile, transport }) {
    const settings = applyProfile(baseSettings, profile);
    const t0 = now();
    const biz = settings.business, cfg = settings.composer;
    const demo = !!settings.api.demoMode;
    const ctx = { review, stars, demo, profile: profile || null, nodes: {}, totalCost: 0, calls: 0, reasons: [] };
    for (const id of NODE_IDS) ctx.nodes[id] = { id, status: 'pending', calls: [], notes: [], ms: 0, cost: 0, output: null };
    const emit = () => onEvent && onEvent(clone(ctx));
    const set = (id, patch) => { Object.assign(ctx.nodes[id], patch); emit(); };
    const mem = memoryView(memory || emptyMemory(), cfg);
    const seed = review + '|' + stars + '|' + mem.replies.length;
    const signals = QPL.runRules(review, stars, settings);
    ctx.signals = signals;

    async function call(node, role, schemaName, vars, mock, label, sysVars) {
      const r = settings.roles[role];
      const system = sysVars ? render(r.system, sysVars) : r.system, user = render(r.user, vars);
      const ts = now();
      let res;
      if (signal && signal.aborted) throw new Error('Durduruldu');
      if (demo) {
        await new Promise((ok) => setTimeout(ok, 350));
        const parsed = mock();
        const est = (s) => Math.ceil((s || '').length / 3.6);
        res = { parsed, raw: JSON.stringify(parsed), modelReturned: r.model + ' (demo)', effortUsed: r.effort, usage: { input: est(system) + est(user), cached: Math.floor(est(system) * 0.8), output: est(JSON.stringify(parsed)) + 1500, reasoning: 1500 } };
      } else {
        res = await (transport || QPL.callLLM)({ apiKey, settings, model: r.model, system, user, schemaName, schema: SCHEMAS[schemaName], effort: r.effort, signal });
      }
      const cost = QPL.costOf(r.model, res.usage, settings);
      const n = ctx.nodes[node];
      n.calls.push({ label: label || r.label, model: r.model, effort: res.effortUsed, viaBatch: !!res.viaBatch, system, user, parsed: res.parsed, usage: res.usage, cost, ms: now() - ts, modelReturned: res.modelReturned });
      n.cost += cost; n.ms += now() - ts; ctx.totalCost += cost; ctx.calls++;
      return res.parsed;
    }

    // 8 · Karar Denetçisi: yalnızca yorumu, yanıtı ve kararı görür; karar mantıksızsa gerekçesini döndürür
    async function checkDecision(outcome, reply) {
      if (cfg.decisionCheck === false || !settings.roles.checker) return null;
      set('checker', { status: 'running' });
      const x = await call('checker', 'checker', 'check', { stars: stars || '-', review: signals.normalized || '(no text)', outcome, reply: reply || '(yanıt yazılmadı)' },
        () => ({ sensible: true, suggested_outcome: outcome, reason: 'Demo: karar mantıklı.' }), ctx.nodes.checker.calls.length ? 'Karar Denetçisi · 2. bakış' : null);
      // Önerisi mevcut kararla aynıysa itiraz sayılmaz (Karar Verici boşuna yeniden çağrılmaz)
      if (!x.sensible && x.suggested_outcome === outcome) x.sensible = true;
      set('checker', { status: 'done', output: x, notes: [x.sensible ? 'Karar mantıklı' : `İtiraz: ${x.reason} (öneri: ${x.suggested_outcome})`] });
      return x;
    }
    // Erken çıkışlarda (engel, kaldırma, hazır yanıt) Karar Verici yoktur: itiraz yalnızca daha temkinli bir sonuca çevirebilir, kod kurallarını gevşetemez
    async function checkEarly(outcome, reply) {
      const x = await checkDecision(outcome, reply);
      if (x && !x.sensible) {
        ctx.reasons.push('Karar Denetçisi itiraz etti: ' + x.reason);
        if (RANK[x.suggested_outcome] > RANK[outcome] && x.suggested_outcome !== 'BLOCKED' && x.suggested_outcome !== 'REMOVAL_REQUEST') return x.suggested_outcome;
      }
      return outcome;
    }

    const finish = (outcome) => {
      for (const id of NODE_IDS) if (ctx.nodes[id].status === 'pending') ctx.nodes[id].status = 'skipped';
      ctx.outcome = outcome;
      ctx.ms = now() - t0;
      emit();
      return ctx;
    };

    try {
      // 1 · Analist
      set('analyst', { status: 'running' });
      // 1 ∥ Yasal Denetçi: yorum platform politikasını ihlal ediyorsa yanıt yazılmaz, kaldırma talebi önerilir
      const platform = settings.platform || 'google';
      const pol = (QPL.POLICIES || {})[platform];
      const ratingOnly = signals.emptyText && (stars || 0) >= 4;
      const legalOn = cfg.legalCheck !== false && settings.roles.legal && pol && !signals.emptyText;
      if (legalOn) set('legal', { status: 'running' });
      // Önce kısa özetle ön eleme; yalnızca şüphe varsa tam politika metniyle doğrulama
      const legalVars = { platform: pol && pol.label, stars: stars || '-', review: signals.normalized || '(no text)' };
      const legalMock = () => ({ violation: /rakip|reklam|hiç gitmedim/i.test(review), removable: /rakip|reklam|hiç gitmedim/i.test(review), confidence: 0.9, rules: [], summary: 'Demo denetimi.' });
      const legalCall = legalOn
        ? (async () => {
          let x = pol.screen ? await call('legal', 'legal', 'policy', legalVars, legalMock, 'Yasal Denetçi · ön eleme', { platform: pol.label, policy: pol.screen }) : null;
          const screened = !!x;
          if (!x || (x.violation && (x.confidence || 0) >= 0.3)) x = await call('legal', 'legal', 'policy', legalVars, legalMock, 'Yasal Denetçi · tam politika', { platform: pol.label, policy: pol.text });
          set('legal', { status: 'done', output: x, notes: [(x.violation ? 'İhlal: ' + x.summary : 'Politika ihlali yok') + (screened && ctx.nodes.legal.calls.length === 1 ? ' (ön elemede temiz; tam politika okunmadı)' : '')] });
          return x;
        })()
        : Promise.resolve(null);
      // Yorumsuz 1–3★: anlaşılacak metin yok; Analist çağrılmaz, boş analiz kodla kurulur
      const noTextLow = signals.emptyText && !ratingOnly;
      const [a, legal] = await Promise.all([
        noTextLow ? Promise.resolve(Object.assign(mockUnderstanding('', stars, signals), { risks: Object.fromEntries(RISK_KEYS.map((k) => [k, 0])) })) : call('analyst', 'analyst', 'understanding', { business_summary: QPL.businessSummary(biz), stars: stars || '-', review: signals.normalized || '(no text)' }, () => mockUnderstanding(review, stars, signals)),
        legalCall,
      ]);
      ctx.legal = legal;
      // Yalnızca küfür/kaba dil ihlali olan gerçek şikâyet: yanıtsız bırakılmaz; taslak yazılır, kaldırma talebi ayrıca önerilir
      const legalHit = legal && legal.violation && legal.removable && (legal.confidence || 0) >= (cfg.legalMinConfidence || 0.7);
      const PROFANE = /küfür|kufur|müstehcen|kaba dil|argo|hakaret içeren dil|profan/i;
      const profanityOnly = legalHit && (legal.rules || []).length > 0 && (legal.rules || []).every((x) => PROFANE.test((x.section || '') + ' ' + (x.policy_quote || ''))) && ((a.complaints || []).length > 0 || (stars || 5) <= 3);
      if (profanityOnly) ctx.profanity = 'Yorum küfür içeriyor; platformdan kaldırma talep edilebilir: ' + legal.summary;
      if (legalHit && !profanityOnly) {
        ctx.analysis = a;
        ctx.reasons = ['Platform koşullarına uymuyor; kaldırma talep edilebilir: ' + legal.summary].concat((legal.rules || []).map((x) => `${x.section}: “${x.review_evidence}”`));
        // Yorum kaldırılabilir olsa da kesin risk (tehdit, sağlık, hukuk) varsa işletme ayrıca uyarılır
        legalBoost(a, signals.normalized);
        const red = ['threat', 'medical', 'legal', 'personal_data'].filter((k) => (a.risks[k] || 0) >= (settings.blockAt[k] || 1));
        if (red.length) ctx.reasons.unshift('Ayrıca kesin risk: ' + red.map((k) => QPL.RISK_LABELS[k]).join(', ') + ' — işletmeye uyarı gider');
        set('analyst', { status: 'done', output: a });
        set('blocked', { status: 'done', notes: ctx.reasons });
        return finish(await checkEarly('REMOVAL_REQUEST', ''));
      }
      if (signals.injection) a.risks.manipulation = Math.max(a.risks.manipulation, 0.95);
      if (signals.spam) a.risks.spam = Math.max(a.risks.spam, 0.9);
      if (signals.specialPersonalData) a.risks.personal_data = Math.max(a.risks.personal_data, 0.92);
      boostScores(a, signals.normalized);
      legalBoost(a, signals.normalized);
      Object.defineProperty(a, '_text', { value: signals.normalized || '', enumerable: false });
      ctx.risk = riskGate(a, stars);
      // İşletme açtıysa: ironik övgüyle anlatılan somut aksilik 1–2★'da sahibine gider
      const ir = (biz.draftRules || {}).ironic_failure;
      if (ir && ir.enabled && a.irony && (stars || 5) <= 2 && (a.complaints || []).some((c) => c.severity !== 'low') && !ctx.risk.ownerCodes.includes('ORDER_ISSUE')) { ctx.risk.ownerHold = true; ctx.risk.ownerCodes.push('ORDER_ISSUE'); ctx.risk.codes.push('ORDER_ISSUE'); if (!ctx.risk.reviewers.includes('MANAGER')) ctx.risk.reviewers.push('MANAGER'); }
      // Teslim edilmeyen sipariş (ör. "teslim edildi görünüyor ama ulaşmadı") Analist hafif puanlasa da sahibine gider
      if (hit(UNDELIVERED, 'undelivered', signals.normalized) && !QPL.ftest(/(almaya|almak için|bakmaya) gelmedi/i, signals.normalized) && !ctx.risk.ownerCodes.includes('ORDER_ISSUE')) { ctx.risk.ownerHold = true; ctx.risk.ownerCodes.push('ORDER_ISSUE'); ctx.risk.codes.push('ORDER_ISSUE'); if (!ctx.risk.reviewers.includes('MANAGER')) ctx.risk.reviewers.push('MANAGER'); }
      ctx.analysis = a;
      const blockers = RISK_KEYS.filter((k) => (a.risks[k] || 0) >= (settings.blockAt[k] || 1));
      if (noTextLow) set('analyst', { status: 'skipped', output: a, notes: ['Yorum metni yok: Analist çağrılmadı'] });
      else set('analyst', { status: 'done', output: a, notes: blockers.length ? ['Kesin risk: ' + blockers.map((k) => QPL.RISK_LABELS[k]).join(', ')] : [] });
      if (blockers.length) {
        ctx.reasons = blockers.map((k) => 'Kesin risk: ' + QPL.RISK_LABELS[k]);
        set('blocked', { status: 'done', notes: ctx.reasons });
        return finish(await checkEarly('BLOCKED', ''));
      }

      // Puansız 4–5★: Yazar çağrılmaz; hazır yanıt havuzundan bellekte son kullanılmayan seçilir ve yayınlanır
      if (ratingOnly) {
        const body = pickStock(mem, seed, biz);
        ctx.replyBody = body;
        ctx.reply = body + (biz.signature ? ' — ' + biz.signature : '');
        set('stock', { status: 'done', output: { reply: body }, notes: [`Puansız ${stars}★: hazır yanıt (${isOnline(biz) ? 'online havuz' : 'mekân havuzu'})`] });
        ctx.reasons = [biz.autoReplyEnabled ? 'Yalnızca puan (4–5★): hazır yanıt otomatik yayınlanır' : 'Otomatik yayın kapalı'];
        const outcome = await checkEarly(biz.autoReplyEnabled ? 'AUTO' : 'DRAFT_ONLY', ctx.reply);
        set(outcome === 'AUTO' ? 'auto' : 'draft', { status: 'done', notes: ctx.reasons });
        ctx.memory = rememberStock(memory, body);
        set('memory', { status: 'done', notes: ['Hazır yanıt ayrı listeye eklendi; sonraki seçimlerde tekrar edilmez'] });
        return finish(outcome);
      }

      // 2 · Brif Motoru
      set('brief', { status: 'running' });
      const { brief, genomeCodes } = buildBrief(a, settings, mem, seed, stars);
      ctx.brief = brief;
      ctx.genomeCodes = Object.fromEntries(brief.genomes.map((g, i) => [g.id, genomeCodes[i]]));
      set('brief', { status: 'done', output: brief, notes: [`${brief.genomes.length} genom seçildi · ${brief.forbidden_terms.length} yasak kelime · ${brief.worn_phrases.length} yıpranmış ifade · bellekte ${mem.replies.length} yanıt`] });

      const ledgerJSON = JSON.stringify(QPL.ledgerList(biz), null, 2);
      const baseVars = { business: QPL.businessText(biz), kb: QPL.kbText(biz), stars: stars || '-', review: signals.normalized || '(no text)' };

      // 3 · Yazar
      set('writer', { status: 'running' });
      const composed = await call('writer', 'writer', 'compose', Object.assign({ brief: JSON.stringify(brief, null, 2) }, baseVars), () => mockCompose(Object.assign({}, brief, { genomes: brief.genomes.map((g, i) => Object.assign({}, g, { code: genomeCodes[i] })) }), a, seed));
      let candidates = (composed.candidates || []).map((c, ci) => ({ genome_id: c.genome_id || 'G' + (ci + 1), sentences: (c.sentences || []).map((s, si) => Object.assign({ acts: [], anchor_ids: [], kb_ids: [], ledger_id: null }, s, { id: (c.genome_id || 'G' + (ci + 1)) + 's' + (si + 1) })) }));
      set('writer', { status: 'done', output: candidates });

      const lockAll = (list, afterRepair) => list.map((c) => Object.assign(lockCandidate(c, { analysis: a, brief, settings, mem, review: signals.normalized || review, afterRepair }), { genome_id: c.genome_id }));

      let chosen = null, decision = null, verdicts = [], reports = [], round = 0, repaired = false, weakPrev = null, candView0 = null;
      while (true) {
        round++;
        // 4 · Kod kilitleri
        set('locks', { status: 'running' });
        reports = lockAll(candidates, round > 1);
        set('locks', { status: 'done', output: reports, notes: [`${round}. tur: ${reports.filter((r) => r.pass).length}/${reports.length} aday temiz`] });
        const passing = reports.filter((r) => r.pass);

        // 5a ∥ 5b · Kör Denetçi ve Karar Verici
        if (passing.length) {
          set('auditor', { status: 'running' }); set('decider', { status: 'running' });
          const sentences = passing.flatMap((r) => r.candidate.sentences.map((s) => ({ id: s.id, text: s.text })));
          const shuffled = sentences.slice().sort((x, y) => hashNum(seed + x.id) - hashNum(seed + y.id));
          const candView = candView0 = passing.map((r) => ({ id: r.genome_id, genome: ctx.genomeCodes[r.genome_id], text: bodyOf(r.candidate), lock_report: r.violations.length ? r.violations : 'clean', deleted_sentences: r.deleted }));
          // Hızlı yol: risksiz, sorusuz olumlu yorumda Karar Verici çağrılmaz; kararı kod verir
          const fast = noTextLow || cfg.fastPraise && !isComplaint(a) && !(a.questions || []).length && RISK_KEYS.every((k) => (a.risks[k] || 0) < 0.1);
          const decCall = fast
            ? Promise.resolve({ ranking: passing.map((r) => ({ id: r.genome_id, understanding: 5, specificity: 4, naturalness: 4, voice: 4, restraint: 5, note: 'fast path' })), best: passing[0].genome_id, decision: 'AUTO', analysis_gaps: [], owner_notes: [], rationale: 'Risksiz olumlu yorum; hızlı yol: karar kod tarafından verildi.' })
              .then((x) => { set('decider', { status: 'skipped', output: x, notes: ['Hızlı yol: risksiz olumlu yorumda çağrılmadı'] }); return x; })
            : call('decider', 'decider', 'decide', Object.assign({ ledger: ledgerJSON, analysis: JSON.stringify(a, null, 2), candidates: JSON.stringify(candView, null, 2) }, baseVars), () => mockDecide(a, passing.map((r) => r.candidate), biz, stars), round > 1 ? 'Karar Verici · 2. tur' : null)
              .then((x) => { set('decider', { status: 'done', output: x }); return x; });
          const [aud, dec] = await Promise.all([
            call('auditor', 'auditor', 'audit', { ledger: ledgerJSON, sentences: JSON.stringify(shuffled, null, 2) }, () => mockAudit(shuffled, biz), round > 1 ? 'Kör Denetçi · 2. tur' : null)
              .then((x) => { set('auditor', { status: 'done', output: x }); return x; }),
            decCall,
          ]);
          verdicts = aud.verdicts || [];
          decision = dec;
        } else {
          ctx.nodes.auditor.notes.push(`${round}. tur: kilitten geçen aday yok`);
          ctx.nodes.decider.notes.push(`${round}. tur: kilitten geçen aday yok`);
        }

        // 6 · Seçim
        set('select', { status: 'running' });
        const ledger = biz.ledger;
        const textOf = (id) => { for (const r of reports) { const s = r.candidate.sentences.find((y) => y.id === id); if (s) return s.text; } return ''; };
        const auditIssues = (gid) => verdicts.filter((x) => x.id.startsWith(gid + 's')).filter((x) =>
          !((x.commitment === 'none' || (x.approved_id && ledger[x.approved_id] && ledger[x.approved_id].enabled) || approvedByText(textOf(x.id), biz)) && !x.admits_fault && !x.blames_customer && !x.personal_data));
        for (const r of reports) {
          r.auditIssues = r.pass ? auditIssues(r.genome_id) : [];
          if (r.pass) r.warnings = (r.warnings || []).concat(verdicts.filter((x) => x.id.startsWith(r.genome_id + 's') && x.negative_loaded).map((x) => ({ id: x.id, lock: 'Kör Denetçi', rule: 'Olumsuz yüklü ifade', hits: [x.evidence] })));
        }
        if (decision) {
          const okIds = (decision.ranking || []).filter((x) => x.understanding > 2 && x.restraint > 2).map((x) => x.id).concat(reports.map((r) => r.genome_id));
          const order = decision.best ? [decision.best].concat(okIds.filter((x) => x !== decision.best)) : okIds;
          chosen = order.map((id) => reports.find((r) => r.genome_id === id)).find((r) => r && r.pass && !r.auditIssues.length) || null;
        }
        set('select', { status: 'done', output: { chosen: chosen ? chosen.genome_id : null }, notes: [chosen ? `${chosen.genome_id} seçildi` : 'Kilitlerden ve denetçiden geçen aday yok'] });
        // Karar Verici yanıtı zayıf bulduysa (kırmızı çizgi yok) bir kez gerekçesiyle onarılır
        // Yorum zaten sahibine/sorumluya bekletiliyorsa Karar Verici'nin "taslak olsun" demesi onarım sebebi değildir
        const weak = chosen && decision && decision.decision === 'DRAFT_ONLY' && !(ctx.risk && (ctx.risk.ownerHold || ctx.risk.hold));
        if (repaired && !chosen && weakPrev) { chosen = weakPrev.report; decision = weakPrev.decision; }
        if ((chosen && !weak) || repaired) break;
        if (weak) weakPrev = { report: chosen, decision };

        // Onarım: yalnızca ihlalli cümleler, bir kez
        repaired = true;
        set('repair', { status: 'running' });
        const worst = (r) => r.violations.length + (r.auditIssues || []).length;
        const base = weak ? chosen : reports.slice().sort((x, y) => worst(x) - worst(y))[0];
        if (weak) chosen = null;
        const problems = (weak ? [{ sentence_id: null, rule: 'Editor: ' + (decision.rationale || 'weak reply') + ' Rewrite so it sounds natural and names the concrete point.', hits: [] }] : []).concat(base.violations.map((v) => ({ sentence_id: v.id || null, rule: v.lock + ': ' + v.rule, hits: v.hits || [] })))
          .concat((base.auditIssues || []).map((x) => ({ sentence_id: x.id, rule: 'Blind auditor: ' + [x.commitment !== 'none' && !x.approved_id ? 'unapproved ' + x.commitment : '', x.admits_fault ? 'admits fault' : '', x.negative_loaded ? 'negative loaded' : '', x.personal_data ? 'personal data' : ''].filter(Boolean).join(', '), hits: [x.evidence] })));
        const repairBrief = Object.assign({}, brief, { genomes: brief.genomes.filter((g) => g.id === base.genome_id), repair: { candidate: base.candidate, violations: problems } });
        const fixed = await call('repair', 'writer', 'compose', Object.assign({ brief: JSON.stringify(repairBrief, null, 2) }, baseVars), () => {
          const m = mockCompose(Object.assign({}, repairBrief, { genomes: repairBrief.genomes.map((g) => Object.assign({}, g, { code: genomeCodes[brief.genomes.indexOf(g)] })) }), a, seed + '|repair');
          return m;
        }, 'Yazar · onarım modu');
        const fc = (fixed.candidates || [])[0];
        if (!fc) { set('repair', { status: 'error', notes: ['Onarım aday döndürmedi'] }); break; }
        candidates = [{ genome_id: base.genome_id, sentences: fc.sentences.map((s, si) => Object.assign({ acts: [], anchor_ids: [], kb_ids: [], ledger_id: null }, s, { id: base.genome_id + 's' + (si + 1) })) }];
        verdicts = []; decision = decision || null;
        ctx.repairLog = { genome: base.genome_id, weak: !!weak, problems, before: bodyOf(base.candidate), after: bodyOf(candidates[0]) };
        set('repair', { status: 'done', output: candidates[0], notes: [`${base.genome_id} için ${problems.length} ihlal düzeltilmeye gönderildi`] });
      }

      ctx.reports = reports;
      ctx.decision = decision;
      let fallback = chosen || reports.slice().sort((x, y) => (x.violations.length + (x.auditIssues || []).length) - (y.violations.length + (y.auditIssues || []).length))[0];
      ctx.chosen = fallback ? fallback.genome_id : null;
      ctx.cleanChoice = !!chosen;

      // 7 · Son Kontrol: seçilen yanıtı kaçırılan kalite hatalarına karşı okur; en fazla iki kez yeniden yazdırır.
      // Her yeni yazım kilitlerden ve Kör Denetçi'den tekrar geçer; daha kötüyse önceki korunur.
      let reviewMajor = false;
      if (chosen && !noTextLow && cfg.finalReview !== false && settings.roles.reviewer) {
        set('review', { status: 'running' });
        const maxR = cfg.reviewRewrites != null ? cfg.reviewRewrites : 2;
        const aSummary = JSON.stringify({ sentiment: a.sentiment, irony: a.irony, primary_complaint: a.primary_complaint, complaints: (a.complaints || []).map((c) => ({ topic: c.neutral_label, severity: c.severity })), praise: (a.praise || []).map((x) => x.topic || x.quote), questions: a.questions, demands_commitment: a.demands_commitment, safe_acknowledgement: !!brief.safe_acknowledgement, allowed_ledger: brief.ledger || undefined }, null, 2);
        const sentView = (c) => JSON.stringify(c.candidate.sentences.map((x) => ({ id: x.id, text: x.text })), null, 2);
        const penalty = (x) => (x.ok ? 0 : (x.issues || []).reduce((t, i) => t + (i.severity === 'major' ? 3 : 1), 0));
        const runReview = (c, label) => call('review', 'reviewer', 'review', Object.assign({ ledger: ledgerJSON, analysis: aSummary, reply: sentView(c) }, baseVars), () => ({ ok: true, issues: [], fix_instruction: '' }), label);
        const isBad = (x, list) => !((x.commitment === 'none' || (x.approved_id && biz.ledger[x.approved_id] && biz.ledger[x.approved_id].enabled) || approvedByText(((list || []).find((y) => y.id === x.id) || {}).text, biz)) && !x.admits_fault && !x.blames_customer && !x.personal_data);
        let cur = chosen, rv = await runReview(cur, 'Son Kontrol · 1. okuma'), attempts = 0;
        const log = [], first = rv;
        const hasMajor = (x) => !x.ok && (x.issues || []).some((i) => i.severity === 'major');
        while (hasMajor(rv) && attempts < maxR) {
          attempts++;
          const gid = cur.genome_id;
          const problems = (rv.issues || []).map((x) => ({ sentence_id: x.sentence_id || null, rule: `Son kontrol (${x.type}, ${x.severity}): ${x.detail}`, hits: [] }))
            .concat(rv.fix_instruction ? [{ sentence_id: null, rule: 'Düzeltme talimatı: ' + rv.fix_instruction, hits: [] }] : []);
          const rb = Object.assign({}, brief, { genomes: brief.genomes.filter((g) => g.id === gid), repair: { candidate: cur.candidate, violations: problems } });
          const fixed = await call('review', 'writer', 'compose', Object.assign({ brief: JSON.stringify(rb, null, 2) }, baseVars), () => mockCompose(Object.assign({}, rb, { genomes: rb.genomes.map((g) => Object.assign({}, g, { code: ctx.genomeCodes[g.id] })) }), a, seed + '|review' + attempts), `Yazar · son kontrol düzeltmesi ${attempts}`);
          const fc = (fixed.candidates || [])[0];
          if (!fc || !(fc.sentences || []).length) { log.push(`${attempts}. düzeltme boş döndü`); continue; }
          const cand = { genome_id: gid, sentences: fc.sentences.map((x, si) => Object.assign({ acts: [], anchor_ids: [], kb_ids: [], ledger_id: null }, x, { id: gid + 's' + (si + 1) })) };
          const lr = Object.assign(lockCandidate(cand, { analysis: a, brief, settings, mem, review: signals.normalized || review }), { genome_id: gid });
          if (!lr.pass) { log.push(`${attempts}. düzeltme kilitten geçemedi; önceki yanıt korundu`); continue; }
          const sv = lr.candidate.sentences.map((x) => ({ id: x.id, text: x.text }));
          const aud = await call('review', 'auditor', 'audit', { ledger: ledgerJSON, sentences: JSON.stringify(sv, null, 2) }, () => mockAudit(sv, biz), `Kör Denetçi · son kontrol ${attempts}`);
          const bad = (aud.verdicts || []).filter((x) => isBad(x, sv));
          if (bad.length) { log.push(`${attempts}. düzeltme Kör Denetçi'den geçemedi; önceki yanıt korundu`); continue; }
          lr.auditIssues = [];
          const rv2 = await runReview(lr, `Son Kontrol · ${attempts + 1}. okuma`);
          if (penalty(rv2) < penalty(rv)) { cur = lr; rv = rv2; reports.push(lr); log.push(`${attempts}. düzeltme kabul edildi`); } else log.push(`${attempts}. düzeltme daha zayıf; önceki yanıt korundu`);
        }
        chosen = cur; fallback = cur;
        reviewMajor = !rv.ok && (rv.issues || []).some((i) => i.severity === 'major');
        ctx.finalReview = { first, final: rv, attempts, log };
        set('review', { status: 'done', output: ctx.finalReview, notes: [(penalty(first) === 0 ? 'Sorun bulunmadı' : `${(first.issues || []).length} sorun bulundu`) + (attempts ? ` · ${attempts} yeniden yazım` : '')].concat(log) });
      }

      // Karar: kırmızı çizgiler BLOCKED; taslak yalnızca işletmenin açtığı kategoriler eşiği aşarsa.
      // Fonksiyon: Karar Denetçisi itiraz ederse Karar Verici'nin yeni kararıyla yeniden çalışır; kod kuralları her seferinde geçerlidir.
      const merge = (decision) => {
        const why = [];
        let outcome = decision && decision.decision === 'BLOCKED' ? 'BLOCKED' : 'AUTO';
        if (outcome === 'BLOCKED') why.push('Karar Verici kırmızı çizgi buldu');
        if (!chosen) { outcome = stricter(outcome, 'DRAFT_ONLY'); why.push('Yanıt kesin bir kilitten geçemedi; ihlaller taslakta işaretli'); }
        if (decision && decision.decision === 'DRAFT_ONLY') { outcome = stricter(outcome, 'DRAFT_ONLY'); why.push('Karar Verici yanıtı zayıf buldu'); }
        if (reviewMajor) { outcome = stricter(outcome, 'DRAFT_ONLY'); why.push('Son Kontrol ciddi bir sorun buldu'); }
        ctx.draftHits = draftTriggers(a, biz);
        // Sorular bilgi bankasından (kb_ids ile) cevaplandıysa "cevap gerektiren soru" kuralı tetiklenmez
        if (fallback) {
          const ans = fallback.candidate.sentences.filter((x) => x.acts.includes('answer') && (x.kb_ids || []).length);
          const answered = Math.max(ans.length, new Set(ans.flatMap((x) => x.kb_ids)).size);
          if (answered && answered >= (a.questions || []).length) ctx.draftHits = ctx.draftHits.filter((t) => t.key !== 'question');
          // Bilgi bankasında cevabı olmayan soru özel kanala yönlendirildiyse yanıt güvenlidir; soru kuralı taslağa düşürmez
          else if ((a.questions || []).length && fallback.candidate.sentences.some((x) => x.text.includes('[[CHANNEL]]'))) ctx.draftHits = ctx.draftHits.filter((t) => t.key !== 'question');
          // Bilgi bankasında cevabı olmayan soruyu yalnızca işletme sahibi cevaplayabilir
          if ((a.questions || []).length && answered < (a.questions || []).length && ctx.risk) { ctx.risk.ownerHold = true; if (!ctx.risk.ownerCodes.includes('OWNER_INFO')) ctx.risk.ownerCodes.push('OWNER_INFO'); if (!ctx.risk.codes.includes('OWNER_INFO')) ctx.risk.codes.push('OWNER_INFO'); if (!ctx.risk.reviewers.includes('OWNER')) ctx.risk.reviewers.push('OWNER'); }
        }
        for (const t of ctx.draftHits) { outcome = stricter(outcome, 'DRAFT_ONLY'); why.push(`${t.label}: ${t.score}/10 (eşik ${t.threshold})`); }
        if (!biz.autoReplyEnabled) { outcome = stricter(outcome, 'DRAFT_ONLY'); why.push('Otomatik yayın kapalı'); }
        if (ctx.profanity) { outcome = stricter(outcome, 'DRAFT_ONLY'); why.unshift(ctx.profanity); }
        // Sahibine gönderme, işletmenin ilgili taslak kuralı açıksa geçerlidir
        if (ctx.risk && ctx.risk.ownerHold) {
          const RULE = { FINANCIAL_DISPUTE: 'money_demand', REFUND_PROMISE: 'demand', ORDER_ISSUE: 'complaint', OWNER_INFO: 'question' };
          const on = (c) => { const rl = (biz.draftRules || {})[RULE[c]]; return rl && rl.enabled; };
          ctx.risk.ownerCodes = ctx.risk.ownerCodes.filter(on);
          ctx.risk.ownerHold = ctx.risk.ownerCodes.length > 0;
        }
        if (ctx.risk && ctx.risk.ownerHold && !ctx.risk.hold) { outcome = stricter(outcome, 'HOLD_AND_ALERT'); why.unshift('İşletme sahibinin işlem yapması gerekiyor (' + ctx.risk.ownerCodes.join(', ') + '): sahibine alarm'); }
        if (ctx.risk && ctx.risk.hold) { outcome = stricter(outcome, 'HOLD_AND_ALERT'); why.unshift('Kritik risk (' + ctx.risk.codes.join(', ') + '): sorumluya alarm · ' + ctx.risk.reviewers.join(', ')); }
        if (!fallback) outcome = 'BLOCKED';
        return { outcome, why };
      };
      let { outcome, why } = merge(decision);
      ctx.reasons = why;

      // Güvenli alındı yanıtı kilitten geçemediyse sabit, ayrıntısız şablon kullanılır
      if (fallback && brief.safe_acknowledgement && (fallback.violations || []).length) {
        fallback = Object.assign({}, fallback, { candidate: { genome_id: fallback.genome_id, sentences: [
          { id: 'T1', text: 'Yaşadığınız durum için üzgünüz.', acts: ['acknowledge'], anchor_ids: [], kb_ids: [], ledger_id: null },
          { id: 'T2', text: 'Dilerseniz bize [[CHANNEL]] üzerinden özel olarak yazabilirsiniz.', acts: ['ledger'], anchor_ids: [], kb_ids: [], ledger_id: 'L2' }] } });
        why.push('Güvenli alındı şablonu kullanıldı');
      }
      if (fallback && outcome !== 'BLOCKED') {
        const body = bodyOf(fallback.candidate);
        ctx.replyBody = body;
        ctx.reply = body.replace(/\[\[CHANNEL\]\]/g, biz.channel || 'iletişim kanalımız') + (biz.signature ? ' — ' + biz.signature : '');
      }
      // 8 · Karar Denetçisi; itirazda Karar Verici gerekçeyle bir kez daha karar verir
      const chk = await checkDecision(outcome, ctx.reply);
      if (chk && !chk.sensible && candView0) {
        const note = `\n\nKARAR DENETÇİSİ İTİRAZI (önceki karar ${outcome}, öneri ${chk.suggested_outcome}): ${chk.reason}\nBu itirazı değerlendirip kararını yeniden ver.`;
        set('decider', { status: 'running' });
        const dec2 = await call('decider', 'decider', 'decide', Object.assign({ ledger: ledgerJSON, analysis: JSON.stringify(a, null, 2), candidates: JSON.stringify(candView0, null, 2) + note }, baseVars), () => mockDecide(a, [fallback.candidate], biz, stars), 'Karar Verici · denetçi itirazıyla');
        set('decider', { status: 'done', output: dec2 });
        const before = outcome;
        ({ outcome, why } = merge(dec2));
        ctx.decision = dec2;
        why.push(`Karar Denetçisi itiraz etti (${chk.reason}); Karar Verici yeniden karar verdi: ${before} → ${outcome}`);
        ctx.reasons = why;
        if (outcome === 'BLOCKED') { ctx.reply = undefined; ctx.replyBody = undefined; }
        // Karar Verici kararı korursa ve Denetçi daha temkinli bir sonuç önermişse yanıt otomatik yayınlanmaz, onaya gider
        if (RANK[chk.suggested_outcome] > RANK[outcome] && outcome === 'AUTO') { outcome = 'DRAFT_ONLY'; why.push('Karar Denetçisi ile Karar Verici anlaşamadı: yanıt otomatik yayınlanmadan onaya bırakıldı'); ctx.reasons = why; }
        ctx.checker = { first: chk, redecided: true, before, after: outcome };
        await checkDecision(outcome, ctx.reply);
      } else if (chk) ctx.checker = { first: chk, redecided: false };
      const outNode = { AUTO: 'auto', DRAFT_ONLY: 'draft', HOLD_AND_ALERT: 'draft', BLOCKED: 'blocked' }[outcome];
      set(outNode, { status: 'done', notes: why });

      // Bellek
      if (ctx.replyBody && (outcome === 'AUTO' || cfg.recordDrafts)) {
        const code = ctx.genomeCodes[ctx.chosen] || genomeCodes[0];
        ctx.memory = remember(memory, ctx.replyBody, code);
        set('memory', { status: 'done', notes: ['Yanıt ve genomu belleğe eklendi'] });
      }
      return finish(outcome);
    } catch (e) {
      const running = NODE_IDS.find((id) => ctx.nodes[id].status === 'running');
      if (running) ctx.nodes[running].status = 'error';
      ctx.error = e.message;
      if (running) ctx.nodes[running].notes.push(e.message);
      ctx.outcome = null;
      ctx.ms = now() - t0;
      emit();
      throw e;
    }
  }

  Object.assign(QPL, {
    DRAFT_KEYS, draftTriggers, SCHEMAS, DIMS, NODE_IDS, runComposer, applyProfile, pickGenomes, genomeInstruction, buildBrief, lockCandidate,
    promiseLock, echoLock, originalityLock, rulesLock, wornPhrases, memoryView, remember, emptyMemory, rememberStock, isComplaint, bodyOf,
    _mock: { mockUnderstanding, mockCompose, mockAudit, mockDecide }, _legalBoost: legalBoost, _UNDELIVERED: UNDELIVERED, _boostScores: boostScores, _riskGate: riskGate, _detectLang: detectLang, _approvedByText: approvedByText,
  });
})();
