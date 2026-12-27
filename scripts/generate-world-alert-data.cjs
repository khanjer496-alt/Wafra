#!/usr/bin/env node
'use strict';
/**
 * Compiles the worldwide alert vocabulary into src/lib/world-alert-data.generated.ts.
 *
 *   node scripts/generate-world-alert-data.cjs [--check]
 *
 * Source: scripts/parser-global-eval/world/words/<region>.json, written from general knowledge of
 * how banks word their alerts, plus the hand-kept additions and removals in overlay.cjs beside it.
 * Bank names, sender IDs and app packages in those sheets are NOT compiled: they are unverified and
 * never decide trust.
 */
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
const WORDS = path.join(ROOT, 'scripts/parser-global-eval/world/words');
const OUT = path.join(ROOT, 'src/lib/world-alert-data.generated.ts');
/** The app's own folding, so the vocabulary can never be spelled differently from the text it meets. */
const { foldText } = (() => {
  const file = path.join(ROOT, 'src/lib/world-fold.ts'); const module = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022' } }).outputText)(module, module.exports);
  return module.exports;
})();

/** One letter per meaning; the reader (world-alert-reader.ts) names them. */
const CONCEPTS = { debitDone: 'd', creditDone: 'c', purchase: 'p', transfer: 't', cash: 'a', fee: 'f', refund: 'r', salary: 's', bill: 'b',
  topup: 'u', subscription: 'v', cashback: 'k', loan: 'l', cardPayment: 'y', failed: 'X', pending: 'H', future: 'F', request: 'Q', otp: 'O',
  promo: 'P', dueOrStatement: 'D', balance: 'B', available: 'A', limit: 'L', card: 'C', account: 'N', merchantBefore: 'm', fromPerson: 'g',
  toPerson: 'o', reference: 'R', dateBefore: 'e', summary: 'S', conditional: 'I', incoming: 'i', outgoing: 'j', deposit: 'q',
  intoYours: 'w', neutral: 'z', neutralDone: 'Z', threshold: 'T', debitNoun: 'n', creditNoun: 'h', receipt: 'Y', today: 'J', tailBefore: 'E', notice: 'W', sending: 'V', approved: 'G', finished: 'K', used: 'M', arrived: 'x' };
const UNSPACED = new Set(['th', 'lo', 'km', 'my', 'ja', 'zh-Hans', 'zh-Hant', 'ko']);

/** In scripts without spaces a finished movement carries its own ending: 已…, …了, …ました, …완료, …แล้ว. */
const FINISHED = /已|了$|成功|完了|しました|されました|ありました|ました|완료|습니다|어요|아요|했|แล้ว|สำเร็จ|ได้รับ|มียอด|คุณ|โดน|ຮັບ|ສຳເລັດ|បាន|ခဲ့|收到|到账|入帳|完成|အောင်မြင်|ပြီးပါပြီ|ပြီး|ແລ້ວ|ជោគជ័យ|រួច|ถูก|ท่าน|เรียกเก็บจาก|ຖືກ|ທ່ານ|ໄດ້|អ្នកទទួលបាន|អ្នកចំណេញ|ပါသည်|ပါပြီ|ရရှိပြီ/;

const GRAMMAR = /^(?:of|for|de|del|di|da|do|du|la|le|el|il|lo|en|em|in|im|am|an|av|af|pa|i|a|o|e|na|no|za|od|sa|w|z|s|po|por|par|per|con|com|mit|von|zu|по|на|в|с|за|од|о|у|от|з)$/;
const fold = (phrase) => foldText(phrase).replace(/\s+/g, ' ').trim();
const collect = () => {
  const languages = {}; const countries = {};
  const add = (lang, concept, phrase) => {
    const text = fold(phrase);
    // A Latin "i" typed inside a Cyrillic word looks right and never matches.
    const mixed = text.split(/[^\p{L}]+/u).find((word) => /[\u0370-\u04ff]/.test(word) && /[a-z]/.test(word) && word !== 'юmoney');
    if (mixed) throw new Error(`${lang} ${concept}: "${mixed}" mixes two alphabets`);
    if (text) (((languages[lang] ??= {})[concept] ??= new Set())).add(text);
  };
  for (const file of fs.readdirSync(WORDS).filter((name) => name.endsWith('.json')).sort()) {
    const sheet = JSON.parse(fs.readFileSync(path.join(WORDS, file), 'utf8'));
    for (const [lang, concepts] of Object.entries(sheet.languages)) for (const [concept, phrases] of Object.entries(concepts)) {
      if (!CONCEPTS[concept]) throw new Error(`${file}: unknown meaning ${concept}`);
      for (const phrase of phrases) add(lang, concept, phrase);
    }
    for (const [code, row] of Object.entries(sheet.countries)) countries[code] = row;
  }
  const overlay = require('./parser-global-eval/world/overlay.cjs');
  for (const [lang, concepts] of Object.entries(overlay.remove)) for (const [concept, phrases] of Object.entries(concepts)) {
    for (const phrase of phrases) languages[lang]?.[concept]?.delete(fold(phrase));
  }
  const sections = { ...overlay.add, conditional: overlay.conditional, intoYours: overlay.intoYours, neutral: overlay.neutral,
    threshold: overlay.threshold, summary: overlay.summary, receipt: overlay.receipt, sending: overlay.sending, notice: overlay.notice, today: overlay.today, tailBefore: overlay.tailBefore, incoming: overlay.incoming, outgoing: overlay.outgoing, deposit: overlay.deposit, used: overlay.used, arrived: overlay.arrived };
  for (const [concept, rows] of Object.entries(sections)) {
    if (!CONCEPTS[concept]) throw new Error(`overlay.cjs: unknown meaning ${concept}`);
    for (const [lang, phrases] of Object.entries(rows)) for (const phrase of phrases) add(lang, concept, phrase);
  }
  // "Approved" finishes a payment like "processed" does; of a loan or a limit it says that nothing was paid.
  for (const concept of ['approved', 'finished']) for (const [lang, phrases] of Object.entries(overlay[concept])) for (const phrase of phrases) { add(lang, concept, phrase); add(lang, 'neutral', phrase); }
  // "Kartenzahlung" and "покупка" name a movement; "bezahlt" and "списано" report one.
  for (const [lang, concepts] of Object.entries(languages)) {
    const nouns = new Set((overlay.nouns[lang] ?? []).flatMap((word) => fold(word).split(' ')));
    const small = new Set(['merchantBefore', 'fromPerson', 'toPerson', 'dateBefore', 'card', 'account'].flatMap((concept) => [...(concepts[concept] ?? [])]).filter((phrase) => !phrase.includes(' ')));
    for (const [done, noun] of [['debitDone', 'debitNoun'], ['creditDone', 'creditNoun'], ['neutral', 'neutral']]) for (const phrase of [...(concepts[done] ?? [])]) {
      const words = phrase.split(' ');
      const named = UNSPACED.has(lang) ? !FINISHED.test(phrase) : words.some((word) => nouns.has(word)) && words.every((word) => nouns.has(word) || small.has(word) || GRAMMAR.test(word));
      if (named) { concepts[done].delete(phrase); add(lang, noun, phrase); } else if (done === 'neutral') add(lang, 'neutralDone', phrase);
    }
  }
  // In scripts without spaces the loop above takes a bare "成功" or "เรียบร้อย" for a noun.
  for (const concept of ['approved', 'finished']) for (const [lang, phrases] of Object.entries(overlay[concept])) if (UNSPACED.has(lang)) for (const phrase of phrases) add(lang, 'neutralDone', phrase);
  // Words that say nothing about the payment. One of three letters is looked at only in the scripts that know no capitals.
  const plain = Object.fromEntries(Object.entries(require('./parser-global-eval/world/plain-words.cjs')).map(([lang, list]) => {
    if (!languages[lang]) throw new Error(`plain-words.cjs: unknown language ${lang}`);
    return [lang, [...new Set(list.map(fold))].filter((word) => word.length > (/^\p{Lo}/u.test(word) ? 2 : 3)).sort()];
  }));
  for (const [code, change] of Object.entries(overlay.countries ?? {})) countries[code] = { ...(countries[code] ?? {}), ...change };
  for (const [code, more] of Object.entries(overlay.written)) if (countries[code]) countries[code] = { ...countries[code], written: [...new Set([...countries[code].written, ...more])] };
  for (const [code, spoken] of Object.entries(overlay.speaks)) if (countries[code]) countries[code] = { ...countries[code], speaks: spoken };
  return { languages, countries, plain };
};
/**
 * A phrase that contains a shorter phrase of the same meaning says nothing more, unless it also holds a word that says
 * something else on its own: "crédito de vencimento" is wages, "vencimento" a due date.
 */
const shrink = (lang, phrases, keepLong, others) => {
  if (keepLong) return [...phrases].sort();
  const inside = (long, short) => (UNSPACED.has(lang) ? long.includes(short) : ` ${long} `.includes(` ${short} `));
  const kept = [];
  for (const phrase of [...phrases].sort((a, b) => a.length - b.length || (a < b ? -1 : 1))) {
    const covered = kept.some((short) => short.length >= (UNSPACED.has(lang) ? 2 : 4) && inside(phrase, short) &&
      !others.some((other) => other.length >= 4 && other !== phrase && inside(phrase, other) && !inside(short, other)));
    if (!covered) kept.push(phrase);
  }
  return kept.sort();
};
const quote = (text) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const render = () => {
  const { languages, countries, plain } = collect();
  const words = Object.keys(languages).sort().map((lang) => {
    const governing = ['failed', 'pending', 'future', 'request', 'otp', 'promo', 'dueOrStatement', 'limit', 'debitDone', 'creditDone', 'debitNoun', 'creditNoun', 'refund'];
    const others = (concept) => governing.filter((name) => name !== concept).flatMap((name) => [...(languages[lang][name] ?? [])]).filter((phrase) => !languages[lang][concept].has(phrase));
    const parts = Object.entries(CONCEPTS).filter(([concept]) => languages[lang][concept]?.size)
      .map(([concept, letter]) => `${letter}:${shrink(lang, languages[lang][concept], concept === 'card' || concept === 'account', others(concept)).join('|')}`);
    return `  ${quote(lang)}: ${quote(parts.join('~'))},`;
  });
  const places = Object.keys(countries).sort().map((code) => {
    const row = countries[code];
    return `  ${code}: ${quote([row.currency, row.written.join('|'), { before: 'b', after: 'a', both: 'x' }[row.where], (row.thousands ?? []).join(''), (row.decimals ?? []).join(''), (row.speaks ?? []).join('|')].join('~'))},`;
  });
  return `/* Generated by scripts/generate-world-alert-data.cjs. Do not edit: change scripts/parser-global-eval/world/ and run it again. */
/* eslint-disable */

/** language -> "meaning letter:phrase|phrase~meaning letter:…", folded as foldText does. */
export const WORLD_WORDS: Readonly<Record<string, string>> = {
${words.join('\n')}
};

/** language -> words that stand beside a payment and say nothing about whether it was made, folded as foldText does. */
export const WORLD_PLAIN: Readonly<Record<string, string>> = {
${Object.keys(plain).sort().map((lang) => `  ${quote(lang)}: ${quote(plain[lang].join(' '))},`).join('\n')}
};

/** country -> "ISO currency~written|written~b(efore), a(fter) or x (both)~grouping marks~decimal marks". */
export const WORLD_COUNTRIES: Readonly<Record<string, string>> = {
${places.join('\n')}
};
`;
};
const text = render();
if (process.argv.includes('--check')) {
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) { console.error('src/lib/world-alert-data.generated.ts is stale: run node scripts/generate-world-alert-data.cjs'); process.exit(1); }
  console.log('world alert data is current');
} else { fs.writeFileSync(OUT, text); console.log(`wrote ${path.relative(ROOT, OUT)} (${text.length} characters)`); }
