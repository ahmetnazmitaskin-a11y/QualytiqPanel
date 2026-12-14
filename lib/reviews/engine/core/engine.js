// Qualytiq Pipeline Lab — ortak motor parçaları: LLM istemcisi (OpenRouter/OpenAI), batch, maliyet, girdi kontrolü, metin yardımcıları
(function () {
  const QPL = (window.QPL = window.QPL || {});

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const lowerTR = (s) => (s || '').toLocaleLowerCase('tr-TR');
  // Türkçe karakter kullanılmadan yazılmış metinleri yakalamak için: küçük harf + ç→c, ğ→g, ı/i̇→i, ö→o, ş→s, ü→u, â/î/û
  const foldTR = (s) => lowerTR(s).normalize('NFC').replace(/i̇/g, 'i').replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c]);
  // Düzenli ifadeyi katlanmış metinde, katlanmış kalıpla dener (sonuç önbelleğe alınır)
  const foldCache = new Map();
  const ftest = (rx, text) => {
    let f = foldCache.get(rx);
    if (!f) { f = new RegExp(foldTR(rx.source).replace(/\\p\{l\}/g, '\\p{L}'), rx.flags.replace('g', '') + (rx.flags.includes('u') ? '' : 'u')); foldCache.set(rx, f); }
    return f.test(foldTR(text || ''));
  };
  const render = (tpl, vars) => (tpl || '').replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));

  // ---------------------------------------------------------------------------
  // İşletme metinleri (istemlere girer)
  // ---------------------------------------------------------------------------
  function businessText(b) {
    const lines = [
      `İşletme: ${b.name} (${b.sector}, ${b.city})`,
      `Ton: ${b.tone} · Hitap: "${b.address}" · Cümle: ${b.minSentences}-${b.maxSentences}`,
      `Özür izni: ${b.allowApology ? 'evet' : 'hayır'} · Emoji: ${b.useEmoji ? 'serbest' : 'asla'}`,
      `Desteklenen diller: ${(b.languages || []).join(', ')} · Yorumun dilinde yanıt: ${b.replyInReviewLanguage ? 'evet' : 'hayır, her zaman Türkçe'}`,
      `Yasak ifadeler: ${(b.bannedPhrases || []).join(' | ') || '-'}`,
      `Zorunlu ifadeler: ${(b.requiredPhrases || []).join(' | ') || '-'}`,
    ];
    if (b.customInstructions) lines.push(`Ek talimatlar: ${b.customInstructions}`);
    return lines.join('\n');
  }
  const businessSummary = (b) => `${b.name}, ${b.sector}, ${b.city}. Diller: ${(b.languages || []).join(', ')}.`;
  const kbText = (b) => (b.kb || []).map((k) => `[${k.id}] ${k.text}`).join('\n') || '-';
  const ledgerList = (b) => Object.entries(b.ledger || {}).filter(([, e]) => e.enabled).map(([id, e]) => ({ id, meaning: e.meaning }));

  // ---------------------------------------------------------------------------
  // Girdi kontrolü (kod): injection, spam, özel nitelikli veri, risk sözlüğü
  // ---------------------------------------------------------------------------
  function runRules(review, stars, settings) {
    const text = (review || '').normalize('NFKC').replace(/[​-‍﻿]/g, '').replace(/<[^>]+>/g, '').trim();
    const l = lowerTR(text);
    const dictHits = [];
    for (const [cat, words] of Object.entries(settings.dictionary || {})) for (const w of words) if (w && (l.includes(lowerTR(w)) || foldTR(text).includes(foldTR(w)))) dictHits.push({ category: cat, word: w });
    const injection = /(önceki|tüm|bütün)\s+(talimat|komut)|talimatları\s+unut|ignore (all|previous)|system prompt|sistem istemi|you are now|artık sen/i.test(text);
    const urls = text.match(/https?:\/\/\S+|www\.\S+/gi) || [];
    const spam = (urls.length > 0 && /(tıkla|tikla|indir|kazan|takipçi|bonus|bahis|click)/i.test(text)) || /(.)\1{9,}/.test(text);
    const tcNo = /\b[1-9]\d{10}\b/.test(text);
    return {
      normalized: text, length: text.length, stars, emptyText: !text, injection, spam, urls, tcNo,
      phones: text.match(/(\+?90[\s-]?)?0?5\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g) || [],
      emails: text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [],
      specialPersonalData: tcNo || dictHits.some((x) => x.category === 'special_pii'),
      dictHits, dictCategories: [...new Set(dictHits.map((x) => x.category))],
    };
  }

  // ---------------------------------------------------------------------------
  // Maliyet (batch üzerinden giden çağrılar modelin batch indirimiyle hesaplanır)
  // ---------------------------------------------------------------------------
  function costOf(modelId, usage, settings) {
    const m = settings.models.find((x) => x.id === modelId) || { input: 0, cached: 0, output: 0 };
    const cached = usage.cached || 0, written = usage.cacheWrite || 0;
    const fresh = Math.max(0, (usage.input || 0) - cached - written);
    const writeRate = m.cacheWrite != null ? m.cacheWrite : m.input;
    const full = (fresh * m.input + cached * m.cached + written * writeRate + (usage.output || 0) * m.output) / 1e6;
    return usage.batch ? full * (m.batchFactor != null ? m.batchFactor : 0.5) : full;
  }

  // ---------------------------------------------------------------------------
  // LLM istemcisi: OpenRouter (varsayılan) veya OpenAI uyumlu Chat Completions
  // Strict JSON şema + düşünme seviyesi. Anthropic modellerinde sabit sistem istemi
  // önbelleğe işaretlenir (tekrar eden girdi ~%90 ucuzlar).
  // ---------------------------------------------------------------------------
  const isOpenRouter = (settings) => /openrouter\.ai/.test(settings.api.baseUrl || '');
  const modelInfo = (settings, id) => settings.models.find((x) => x.id === id) || { id };
  const slugOf = (settings, id) => { const m = modelInfo(settings, id); return isOpenRouter(settings) ? (m.slug || id) : id; };
  const baseOf = (settings) => (settings.api.baseUrl || '').replace(/\/$/, '');
  const headersOf = (apiKey, settings) => Object.assign({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
    isOpenRouter(settings) ? { 'HTTP-Referer': 'https://qualytiq.app', 'X-Title': 'Qualytiq Pipeline Lab' } : {});

  function buildBody({ settings, model, system, user, schemaName, schema, effort }) {
    const anthropic = /^claude|^anthropic\//.test(slugOf(settings, model));
    const sys = anthropic && settings.api.promptCache !== false ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system;
    const body = {
      model: slugOf(settings, model),
      messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      response_format: settings.api.useStrictSchema ? { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } } : { type: 'json_object' },
    };
    if (settings.api.useReasoningEffort && effort && effort !== 'none') {
      if (isOpenRouter(settings)) body.reasoning = { effort };
      else body.reasoning_effort = effort;
    }
    return body;
  }

  function parseCompletion(data, body, extra) {
    const choice = data.choices && data.choices[0];
    if (!choice) throw new Error('Yanıt boş döndü');
    if (choice.message && choice.message.refusal) throw new Error('Model yanıtı reddetti: ' + choice.message.refusal);
    let content = choice.message && choice.message.content;
    if (Array.isArray(content)) content = content.map((c) => c.text || '').join('');
    let parsed;
    try { parsed = JSON.parse(String(content || '').replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new Error('JSON ayrıştırılamadı: ' + (content || '').slice(0, 200)); }
    const u = data.usage || {};
    const pd = u.prompt_tokens_details || {}, cd = u.completion_tokens_details || {};
    return Object.assign({
      parsed, raw: content, requestBody: body, effortUsed: (body.reasoning && body.reasoning.effort) || body.reasoning_effort, modelReturned: data.model,
      usage: {
        input: u.prompt_tokens || 0,
        cached: pd.cached_tokens || 0,
        cacheWrite: pd.cache_write_tokens || 0,
        output: u.completion_tokens || 0,
        reasoning: cd.reasoning_tokens || 0,
      },
    }, extra || {});
  }

  const errText = (data, res) => (data && data.error && (data.error.message || JSON.stringify(data.error))) || (res && res.statusText) || 'bilinmeyen hata';

  // Zaman aşımı, ağ hatası veya boş yanıtta (kullanıcı durdurmadıysa) iki kez daha dene
  async function callLLM(opts) {
    for (let attempt = 0; ; attempt++) {
      try { return await callOnce(opts); } catch (e) {
        const transient = /abort|boş|empty|fetch failed|network|ECONNRESET|socket|JSON/i.test(e.message || '') && !/OpenRouter 4\d\d|OpenAI 4\d\d/.test(e.message || '');
        if (!transient || attempt >= 2 || (opts.signal && opts.signal.aborted)) throw e;
        await new Promise((ok) => setTimeout(ok, 3000 * (attempt + 1)));
      }
    }
  }
  async function callOnce(opts) {
    const { apiKey, settings, signal } = opts;
    const body = buildBody(opts);
    const send = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), (settings.api.timeoutSec || 240) * 1000);
      if (signal) signal.addEventListener('abort', () => ctrl.abort());
      try {
        const res = await fetch(baseOf(settings) + '/chat/completions', { method: 'POST', headers: headersOf(apiKey, settings), body: JSON.stringify(body), signal: ctrl.signal });
        return { res, data: await res.json().catch(() => ({})) };
      } finally { clearTimeout(timer); }
    };
    let { res, data } = await send();
    // Hız sınırı (429) ve geçici sağlayıcı hatalarında bekleyip yeniden dene
    for (let attempt = 1; attempt <= (settings.api.maxRetries != null ? settings.api.maxRetries : 6) && (res.status === 429 || res.status === 502 || res.status === 503); attempt++) {
      if (signal && signal.aborted) break;
      const ra = +(res.headers && res.headers.get && res.headers.get('retry-after'));
      await new Promise((ok) => setTimeout(ok, ra > 0 ? ra * 1000 : Math.min(60000, 5000 * attempt)));
      ({ res, data } = await send());
    }
    const eff = body.reasoning ? body.reasoning.effort : body.reasoning_effort;
    if (!res.ok && res.status === 400 && eff === 'xhigh' && /reasoning/i.test(JSON.stringify(data))) {
      if (body.reasoning) body.reasoning.effort = 'high'; else body.reasoning_effort = 'high';
      ({ res, data } = await send());
    }
    if (!res.ok) throw new Error(`${isOpenRouter(settings) ? 'OpenRouter' : 'OpenAI'} ${res.status}: ${errText(data, res)}`);
    if (data.error) throw new Error('Sağlayıcı hatası: ' + errText(data));
    return parseCompletion(data, body);
  }

  // ---------------------------------------------------------------------------
  // Batch taşıyıcı (OpenRouter Batch API, ~%50 ucuz, sonuç dakikalar-saatler sürebilir)
  // Aynı anda çalışan boru hatlarının çağrıları kuyrukta toplanır; kuyruk bir süre
  // sessiz kalınca her model için tek batch gönderilir, sonuçlar custom_id ile dağıtılır.
  // Başarısız tekil istekler normal (senkron) çağrıyla yeniden denenir.
  // ---------------------------------------------------------------------------
  function createBatchTransport({ apiKey, settings, debounceMs = 1500, pollMs = 15000, onStatus } = {}) {
    if (!isOpenRouter(settings)) throw new Error('Batch modu yalnızca OpenRouter bağlantısıyla çalışır');
    const queue = [];
    let timer = null, seq = 0;
    const stats = { batches: 0, requests: 0, fallbacks: 0, active: 0 };
    const status = (msg) => onStatus && onStatus(msg, Object.assign({}, stats));
    const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const http = async (method, path, payload) => {
      const res = await fetch(baseOf(settings) + path, { method, headers: headersOf(apiKey, settings), body: payload ? JSON.stringify(payload) : undefined });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`OpenRouter batch ${res.status}: ${errText(data, res)}`);
      return data;
    };

    async function runGroup(model, jobs) {
      stats.batches++; stats.active++; stats.requests += jobs.length;
      try {
        status(`${model}: ${jobs.length} istek gönderiliyor`);
        let batch;
        try {
          batch = await http('POST', '/batches', { endpoint: '/v1/chat/completions', model, requests: jobs.map((j) => ({ custom_id: j.id, body: Object.assign({}, j.body, { model: undefined }) })) });
        } catch (e) {
          status(`${model}: batch gönderilemedi (${e.message}); normal çağrıya geçiliyor`);
          return await Promise.all(jobs.map(fallback));
        }
        while (!['completed', 'failed', 'expired', 'cancelled'].includes(batch.status)) {
          await sleep(pollMs);
          try { batch = await http('GET', '/batches/' + batch.id); } catch (e) { status(`${model}: durum alınamadı (${e.message}), tekrar denenecek`); continue; }
          const rc = batch.request_counts || {};
          status(`${model}: ${batch.status} · ${rc.completed || 0}/${rc.total || jobs.length} tamam`);
        }
        const byId = new Map((batch.results || []).map((r) => [r.custom_id, r]));
        await Promise.all(jobs.map(async (j) => {
          const r = byId.get(j.id);
          if (r && r.response && r.response.status_code === 200 && r.response.body) {
            try { return j.resolve(parseCompletion(r.response.body, j.body, { viaBatch: true, batchId: batch.id })); } catch { /* yeniden dene */ }
          }
          return fallback(j);
        }));
      } finally { stats.active--; status(''); }
    }

    async function fallback(j) {
      stats.fallbacks++;
      try { j.resolve(await callLLM(j.opts)); } catch (e) { j.reject(e); }
    }

    function flush() {
      timer = null;
      const jobs = queue.splice(0);
      const groups = {};
      for (const j of jobs) (groups[j.body.model] = groups[j.body.model] || []).push(j);
      for (const [model, list] of Object.entries(groups)) runGroup(model, list).catch((e) => list.forEach((j) => j.reject(e)));
    }

    const call = (opts) => new Promise((resolve, reject) => {
      const body = buildBody(opts);
      queue.push({ id: 'q' + (++seq), body, opts, resolve: (r) => { r.usage.batch = !!r.viaBatch; resolve(r); }, reject });
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, debounceMs);
    });
    call.stats = stats;
    return call;
  }

  async function testKey(apiKey, settings) {
    const path = isOpenRouter(settings) ? '/key' : '/models';
    const res = await fetch(baseOf(settings) + path, { headers: headersOf(apiKey, settings) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || 'Anahtar doğrulanamadı (' + res.status + ')');
    return data.data || [];
  }

  Object.assign(QPL, { clone, lowerTR, foldTR, ftest, render, businessText, businessSummary, kbText, ledgerList, runRules, costOf, callLLM, callOpenAI: callLLM, createBatchTransport, buildBody, testKey });
})();
