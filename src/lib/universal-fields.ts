import { missingUniversalField, type UniversalBankEvent, type UniversalField, type UniversalInstrument, type UniversalParseContext } from '@/lib/universal-types';
import { normalizeAlertText, type SourceSpan } from '@/lib/alert-draft';
import { extractUniversalDates } from '@/lib/universal-dates';

interface Observation<T> { value: T; span: SourceSpan }
const resolve = <T>(items: Observation<T>[]): UniversalField<T> => {
  if (!items.length) return missingUniversalField();
  const values = items.map((item) => item.value).filter((value, index, all) =>
    all.findIndex((other) => JSON.stringify(other).toLocaleLowerCase() === JSON.stringify(value).toLocaleLowerCase()) === index);
  return {
    value: values.length === 1 ? values[0] : null,
    evidence: values.length === 1 ? 'explicit' : 'ambiguous',
    spans: items.map((item) => item.span), alternatives: values.length === 1 ? [] : values,
    issues: values.length > 1 ? ['conflicting-field-values'] : [],
  };
};

const MERCHANT_LABEL = /(?:^|[^\p{L}\p{N}])(?:desc(?:ription)?|narration|merchant|payee|beneficiary|seller|commerçant|bénéficiaire|händler|empfänger|comercio|beneficiario|esercente|begunstigde|利用先|التاجر|المستفيد)\s*[:：=-]\s*/giu;
const MERCHANT_PREPOSITION = /(?:^|[^\p{L}\p{N}])(?:at|to|trf\s+to|from|chez|bei|von|en|em|an|aan|presso|bij|στο|στη|στην|в|لدى|عند|لصالح)\s+/giu;
// The pack languages' payee prepositions ("Vous avez envoyé 12,00 € à
// Camille", "par FREE MOBILE", "door ZIGGO", "do JAN KOWALSKI"). Short and
// common words, so case-sensitive (only a capitalised name after them is a
// payee) and a last resort. Such a payee is never posting corroboration
// (best-effort-autopost.ts corroboratingMerchant).
const PAYEE_PREPOSITION = /(?:^|[^\p{L}\p{N}])(?:à|par|door|do)\s+(?=\p{Lu})/gu;
// "at NOON.COM on your account ending 1234 has been refunded" ends the name at "on your account" as "on your card" does;
// unmasked, the dot in NOON.COM ended the clause and the refund read as a purchase (CEO 1014684b, fix4b).
const MERCHANT_TAIL = /\s+(?:um\s+\d|(?:avl|avail(?:able)?)\.?\s*(?:bal(?:ance)?|lmt|limit)\b|(?:on|le|am|el|il|op|em)\s+\d|on\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d|from\s+(?:your\s+)?(?:account|acct?|a\/?c|card|checking|savings)\b|posted\b|(?:with|using|via|über)\b|to\s+(?:(?:your|the)\s+)?(?:card|account)\b|\d{1,2}:\d{2}\b|(?:ref(?:erence)?(?:\s*no)?|refno|txn|transaction\s+(?:id|date))\b|(?:was|has|have|is|were|will|wurde|wurden|ist|wird|wordt|worden|werd)\b|con\s+(?:tu|su)\s+tarjeta\b|com\s+o\s+cart[aã]o\b|بتاريخ|رقم\s+(?:المرجع|العملية)|con\s+(?:tu|su|la|el)\s+(?:\p{L}+\s+){0,2}(?:tarjeta|carta|visa|mastercard|d[eé]bito|cr[eé]dito)(?![\p{L}\p{N}])|con\s+carta(?![\p{L}\p{N}])|met\s+(?:je\s+|uw\s+)?(?:bank)?(?:pas|kaart)(?![\p{L}\p{N}])|con\s+(?:la\s+)?tarjeta(?![\p{L}\p{N}])|com\s+cart[aã]o(?![\p{L}\p{N}])|avec\s+carte(?![\p{L}\p{N}])|kart[ąa](?![\p{L}\p{N}])|με\s+κ[άα]ρτα(?![\p{L}\p{N}])|по\s+карте(?![\p{L}\p{N}])|avec\s+(?:votre|ta|la)\s+carte(?![\p{L}\p{N}])|(?:effectu[ée]e?|r[ée]alis[ée]e?)\s+(?:avec|le|par)\b|aceptad[oa](?=\s*[.!]?\s*$)|mit\s+(?:ihrer\s+|deiner\s+)?(?:\p{L}*karte)(?![\p{L}\p{N}])|para\s+o\s+cart[aã]o(?![\p{L}\p{N}])|on\s+(?:your\s+)?(?:\p{L}+\s+){0,3}card(?![\p{L}\p{N}])|on\s+(?:your\s+)?(?:\p{L}+\s+){0,2}account(?![\p{L}\p{N}])|(?:del|alle)\s+\d|(?:current|available|remaining|closing)\s+(?:credit\s+)?(?:balance|limit)(?![\p{L}\p{N}]))/iu;
const MERCHANT_TRAILING_VERB = /\s+(?:made|bezahlt|erhalten|gesendet|überwiesen|abgebucht|eseguit[oa]|effettuat[oa]|effectu[ée]e?|r[ée]alis[ée]e?|aceptad[oa]|realizad[oa]|betaald|ontvangen|is\s+gelukt|zrealizowana|successful(?:ly)?|completed|erfolgreich)$/iu;
const BALANCE_FIELD_TAIL = /\s+(?:(?:available|current|remaining|closing)\s+(?:credit\s+)?(?:balance|limit)|(?:avl|avail)\.?\s*(?:bal(?:ance)?|limit)|balance|credit\s+limit|الرصيد(?:\s+(?:المتاح|الحالي))?)\s*[:=-]?\s*$/iu;
const BALANCE_FIELD_BEFORE_MONEY = new RegExp(
  BALANCE_FIELD_TAIL.source.replace(/\$$/u, '') + String.raw`(?=(?:[A-Z]{3}\s*[+-]?\d|[+-]?\d[\d.,]*\s*[A-Z]{3}\b))`, 'iu');
// These are clauses about the payment, not words in its seller's name. Keep
// their text outside the merchant span so downstream status checks can see it.
// A bare status word only terminates at the end or before a reason: names such
// as DECLINED CAFE and THE PENDING CAFE remain intact.
const MERCHANT_STATUS_TAIL = /\s+(?:(?:abgelehnt|geweigerd|rechazado)(?=\s*(?:$|op\b|wegen\b|omdat\b))|requires?\s+(?:(?:an?|your)\s+)?(?:otp(?=\b|\d)|verification\s+code\b|security\s+code\b|one[ -]time\s+(?:code|password)\b)|(?:declined|failed|rejected|unsuccessful)(?=\s*(?:$|due\b|because\b|for\b))|pending(?:\s+(?:authori[sz]ation|processing|approval|confirmation|verification)\b|\s*$)|awaiting\s+(?:authori[sz]ation|approval|confirmation|verification)\b|scheduled\s+(?:for|on|to)\b|(?:pendente|pendiente|rechazad[oa]|recusad[oa]|negad[oa]|declinad[oa]|cancelad[oa]|(?:n[aã]o|no)\s+(?:aprovad[oa]|aprobad[oa]|autorizad[oa]))(?=\s*(?:$|de\b|por\b|pelo\b|pela\b))|(?:se\s+(?:cargar|abonar|aplicar|reflejar)[aá]|ser[aá]\s+(?:cargad|abonad|debitad|creditad|lan[cç]ad|processad)[oa]|retenid[oa]|bloquead[oa]|estornad[oa]|en\s+revisi[oó]n|no\s+procede|requiere|aguarda|on\s+hold|requires?\s+your)(?=$|[^\p{L}\p{N}])|(?:em\s+processamento|en\s+proceso|aguardando\s+(?:aprova[cç][aã]o|confirma[cç][aã]o|autoriza[cç][aã]o)|pendiente\s+de\s+(?:autorizaci[oó]n|aprobaci[oó]n))(?=$|[^\p{L}\p{N}]))/iu;
// Portuguese/Spanish lifecycle words above follow the same rule as English:
// a trailing status word is not part of the merchant name, so it cannot be
// masked away as merchant text and let a pending/declined alert post.
const NOT_MERCHANT = /^(?:未払い|今回|本次交易)$|^(?:dich|dir|uns|euch|ihnen|jou|toi|vous|ti|te)$|^(?:ihr(?:e|er|em|en)?|tu|su|sus|votre|vos|sua|seu)\s+(?:karte|konto|tarjeta|cuenta|carte|compte|cart[aã]o|conta)\b|^(?:cheq(?:ue)?|current|savings?|checking|credit|debit)\s+(?:a\/?c|acc(?:oun)?t)\b|^(?:su|tu|sua)\s+(?:cuenta|conta)\b|^(?:(?:your|the|an?)\s+)?(?:account|a\/?c|card|credit\s+card|debit\s+card|bank\s+account|statement|USD|AED|SAR|EUR|GBP|INR)\b|^(?:view|avoid|contact|call|visit|check|download|log\s*in|pay|confirm|verify|report)\b|^(?:حساب|بطاق|كشف\s+الحساب)|^(?:(?:an?|the)\s+)?(?:atm|cajero|caj)(?![\p{L}\p{N}])|^(?:acct|acc)(?![\p{L}\p{N}])|^(?:일시불|할부)|^pesos(?![\p{L}\p{N}])/iu;
const MOVEMENT_CONTEXT = /\b(?:made\s+an?|withdrew|used\s+for|purchase|charged|paid|debited|credited|received|sent|transfer(?:red)?|spent|payment|paiement|débité|crédité|kartenzahlung|abgebucht|belastet|compra|pagado|pagamento|acquisto|addebitato|pinbetaling|betaling|kaartbetaling|betaald|afgeschreven|abonnementzahlung|remboursement|reembolso|refund)\b|شراء|خصم|دفع|تحويل|استلام/iu;

const ownsMovement = (text: string, at: number, moneySpans: readonly SourceSpan[]): boolean => {
  let start = at;
  while (start > 0 && at - start < 160) {
    const index = start - 1, character = text[index];
    // A run of mask dots ("a/c..1234") is masking, not a sentence end.
    // "Rs.3,450.00" / "Tk.50": a short currency abbreviation glued to its figure
    // by a dot is part of the amount, not the end of the sentence.
    const glued = character === '.' && /\d/u.test(text[index + 1] ?? '') && /(?:^|[^\p{L}])[\p{L}]{1,4}$/u.test(text.slice(Math.max(0, index - 4), index));
    if (/[\n;!?。।]/u.test(character) || (character === '.' && !glued && !/\bno\.$/iu.test(text.slice(Math.max(0, index - 3), index + 1)) &&
        text[index - 1] !== '.' && text[index + 1] !== '.' &&
        (!/\d/u.test(text[index - 1] ?? '') || !/\d/u.test(text[index + 1] ?? '')))) break;
    start -= 1;
  }
  const prefix = text.slice(start, at);
  if (/\b(?:call|contact|visit|log\s*in)\b/iu.test(prefix) || /\b(?:due|owing)\s*$/iu.test(prefix)) return false;
  return MOVEMENT_CONTEXT.test(prefix) || moneySpans.some((span) => span.start >= start && span.end <= at);
};

const merchantFields = (text: string, moneySpans: readonly SourceSpan[]): UniversalField<string> => {
  const observations: Observation<string>[] = [];
  const refundFrom = /(?:remboursement\s+(?:de\s+[A-Z]{3}\s*\d[\d.,]*\s+)?reçu|reembolso\s+recibido)\s+de\s+/giu;
  const billSupplier = /(?:stromrechnung\s+von|factura\s+de\s+agua\s+de|assinatura\s+da|mensalidade\s+da)\s+/giu;
  const symbolicAt = /\s@\s+/gu;
  // "You made a $45.67 transaction with STARBUCKS" names the seller after
  // WITH, which is otherwise a payment-method word ("with your card"); so does
  // "an online, phone, or mail transaction of $30.00 with EXXON".
  const transactionWith = /(?:^|[^\p{L}\p{N}])transaction(?:\s+of\s+(?:[A-Z]{3}\s?)?[$€£]?\d[\d.,]{0,15})?\s+with\s+(?!(?:your|the|an?)\b)/giu;
  // Saudi field layouts name a seller/remitter/biller on its own labelled
  // line. "من:" is not a generic merchant preposition: the financial heading
  // and amount label must qualify it, and recipient/account labels stay out.
  const arabicStructuredLabel = /(?:^|\n)\s*(?:لدى|من|جهة|الجهة)\s*[:：]\s*/gu;
  const arabicFinancialDocument = /^\s*(?:شراء|حوالة\s+(?:(?:محلية|داخلية|دولية|سريعة|فورية)\s+)?واردة|سداد\s+فاتورة|مدفوعات\s+وزارة\s+الداخلية)(?=$|[\s:؛])/u.test(text) &&
    /(?:^|\n)\s*مبلغ\s*:/u.test(text);
  const refundFor = /\brefund\s+(?:processed|credited|received|completed|posted)\s+for\s+/giu;
  for (const pattern of [MERCHANT_LABEL, MERCHANT_PREPOSITION, refundFrom, symbolicAt, billSupplier, transactionWith,
    arabicStructuredLabel, refundFor, PAYEE_PREPOSITION]) {
    // The short payee words are a last resort: "à Paris chez CARREFOUR" names CARREFOUR.
    if (pattern === PAYEE_PREPOSITION && observations.length) continue;
    for (const match of text.matchAll(pattern)) {
      if (pattern === arabicStructuredLabel && !arabicFinancialDocument) continue;
      // "From HSBC:" is an issuer header; "contact us at ..." is support.
      // A bare preposition requires movement evidence in its own clause.
      if ((pattern === MERCHANT_PREPOSITION || pattern === PAYEE_PREPOSITION || pattern === symbolicAt || pattern === transactionWith) && !ownsMovement(text, match.index!, moneySpans)) continue;
      if (pattern === billSupplier && /\b(?:call|contact|visit|log\s*in|for\s+help)\b/iu.test(
        text.slice(Math.max(0, match.index! - 160), match.index!).split(/[.!?;。।\n]/u).at(-1) ?? '',
      )) continue;
      let labelEnd = match.index! + match[0].length;
      // "purchased from 512345 - Shoa Supermarket": the till/agent number is not the seller.
      if (pattern === MERCHANT_PREPOSITION) labelEnd += text.slice(labelEnd).match(/^\d{4,8}\s+[-–]\s+(?=\p{L})/u)?.[0].length ?? 0;
      // A chain may open with digits: "7-ELEVEN", "24 SEVEN" — but only when letters follow.
      const candidate = text.slice(labelEnd, labelEnd + 97).match(/^(?:[\p{L}%]|\d{1,3}[- ]?(?=\p{L}))[\p{L}\p{M}\p{N}% &'’*/+()._-]{0,95}/u)?.[0];
      if (!candidate) continue;
      let value = candidate.split(/(?<!(?:^|[^\p{L}])(?:mr|mrs|ms|miss|dr|shri|smt|sri))\.(?=\s|$)/iu)[0];
      // A labelled description opens with the channel, not the seller:
      // "Desc: POS PURCHASE SHOPRITE LEKKI". The channel words stay outside the
      // merchant span so the posting evidence they carry is still read.
      let lead = 0;
      if (pattern === MERCHANT_LABEL) {
        const channel = value.match(/^(?:pos\s+purchase|pos|purchase|card\s+purchase|online\s+purchase)\s+(?=\p{L})/iu);
        if (channel) { lead = channel[0].length; value = value.slice(lead); }
      }
      const start = labelEnd + lead;
      const tails = [pattern === billSupplier ? value.search(/\s+(?:(?:no|não|será|está)\s+)?(?:pagada|paga)(?=\s*$)|\s+será\s+(?:cobrada|renovada)\b/iu) : -1, value.search(MERCHANT_TAIL), value.search(MERCHANT_STATUS_TAIL), value.search(BALANCE_FIELD_BEFORE_MONEY)]
        .filter((index) => index >= 0);
      const timeTail = text.slice(start, start + 97).search(/\s+\d{1,2}:\d{2}(?=\s|[.。।!?;]|$)/u);
      if (timeTail >= 0 && timeTail <= value.length) tails.push(timeTail);
      // Money after a merchant ends its name. A connector such as "for" or
      // "of" belongs to the price, while NEW BALANCE remains a whole name.
      const nextMoney = moneySpans.filter((span) => span.start >= start && span.start < start + value.length)
        .sort((a, b) => a.start - b.start)[0];
      if (nextMoney) {
        const beforeMoney = value.slice(0, nextMoney.start - start).replace(/\s+per\s*$/iu, '');
        const balanceLabel = beforeMoney.search(BALANCE_FIELD_TAIL);
        tails.push(balanceLabel >= 0 ? balanceLabel : beforeMoney.length);
      }
      if (tails.length) value = value.slice(0, Math.min(...tails));
      value = value.trim().replace(/\s+(?:for|of)$/iu, '').replace(/[.*_-]+$/u, '').trim();
      // "at a TD ATM": a lower-case article before a capitalised name is not part of it.
      const article = /^(?:a|an)\s+(?=\p{Lu})/u.exec(value)?.[0].length ?? 0;
      if (article) value = value.slice(article);
      // The posting verb often trails the name ("REWE Markt GmbH bezahlt", "Daraz Ltd successful"):
      // keep it outside the span so the status reader still sees it.
      value = value.replace(MERCHANT_TRAILING_VERB, '').trim();
      const end = start + article + value.length;
      if ((value.match(/\p{L}/gu) ?? []).length < 2 || NOT_MERCHANT.test(value) ||
          /\b(?:your|yours|please)\b/iu.test(value) || /^[A-Z]{2}\d[A-Z\d ]{6,}$/iu.test(value) ||
          // "From HDFC Bank Card x1234 At SHOP": an instrument phrase, not a seller.
          /\b(?:card|a\/?c|acc(?:ount|t)?)\s+(?:no\.?\s*)?[xX*•.]*\d/iu.test(value)) continue;
      // Reaching the bounded read limit is not proof that the name ended.
      if (end >= start + 96 && /[\p{L}\p{N}]/u.test(text[end] ?? '')) continue;
      if (moneySpans.some((span) => start < span.end && end > span.start)) continue;
      observations.push({ value, span: { start: start + article, end } });
    }
  }
  // These bounded, source-evidenced forms place the seller before a local
  // payment marker. Do not expose a broad reverse-word scan as merchant proof.
  const localForms = [
    // "spent using card XX5678 on 07-Sep-26 on AMAZON PAY IN": a second "on" after the date names the seller.
    /((?:\d{1,2}[-/ ][A-Za-z]{3,9}[-/ ]\d{2,4}|\d{4}-\d{2}-\d{2})\s+on\s+)([\p{L}][\p{L}\p{M}\p{N} &'’*/+()._-]{1,95}?)(?=\s*(?:\.\s|\.?$))/giu,
    // Portuguese "efetuada no PINGO DOCE com o cartão", Polish "w BIEDRONKA
    // zostala", Korean "12,000원 GS25 강남점 10/02", Hindi "BIGBASKET को भुगतान".
    /(efetuad[ao]\s+(?:no|na|em)\s+)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+(?=com\b)/giu,
    /([A-Z]{3}\s+w\s+)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+(?=zosta[lł]a)/gu,
    /(\d[\d,]*원\s+)([\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+(?=\d{1,2}\/\d{1,2}\b)/gu,
    /((?:^|[।,]\s*))([A-Za-z\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+को\s+(?=भुगतान)/gu,
    /(\d{4}-\d{2}-\d{2}\s+tarihinde\s+(?:\d{4}\s+ile\s+biten\s+kartınızla\s+)?)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+işyerinde(?:ki)?\s+(?=[A-Z]{3}\s*\d)/giu,
    /(कार्ड\s+\d{4}\s+से\s+)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+पर\s+(?=[A-Z]{3}\s*\d)/gu,
    /((?:^|[।\n\]])\s*)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+से\s+(?=[A-Z]{3}\s*\d[\d.,]*\s+(?:की\s+रिफंड\s+राशि|का\s+रिफंड))/gu,
    /((?:银行卡(?:于\d{4}-\d{2}-\d{2})?|^|[。:：，,\s日])在)([\p{L}\p{M}\p{N} &'’.*_-]{2,96}?)消费(?:成功|失败|被拒绝)/gu,
    /(退款到账通知[:：]\s*)([\p{L}\p{M}\p{N} &'’.*_-]{2,96}?)退回(?=[A-Z]{3}\s*\d)/gu,
    /((?:^|[.!?。।;\n\]])\s*)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+işyerindeki\s+(?=[A-Z]{3}\s*\d)/giu,
    // Turkish banks date the receipt day-first and name the shop with the
    // ablative: "02.10.2026 tarihinde MIGROS işyerinden 456,75 TL".
    /(\d{2}[./]\d{2}[./]\d{4}\s+tarihinde\s+)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+i[sş]yerinden\s+(?=\d)/giu,
    /((?:^|[.!?。।;\n\]])\s*)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+alışverişiniz\s+tamamlandı/giu,
    /(تم\s+سداد\s+فاتورة\s+)([\p{L}\p{M}][\p{L}\p{M}\p{N} &'’.*_-]{1,95}?)\s+بنجاح(?=\s*[.。।;]|\s*$)/gu,
    /((?:^|[.!?。।;\n\]])\s*)([\p{L}\p{M}\p{N} &'’.*_-]{2,96}?)での購入が完了しました/gu,
    /((?:^|[.!?。।;\n\]])\s*)([\p{L}\p{M}\p{N} &'’.*_-]{2,96}?)の電気料金の請求です/gu,
    /((?:^|[.!?。।;\n\]])\s*您在)([\p{L}\p{M}\p{N} &'’.*_-]{2,96}?)的消费已完成/gu,
    /((?:^|[.!?。।;\n\]])\s*)([\p{L}\p{M}\p{N} &'’.*_-]{2,96}?)的退款(?=\s*(?:[A-Z]{3}\s*\d|[$€£¥]\s*\d)[\d.,]*\s*已到账)/gu,
  ];
  for (const pattern of localForms) for (const match of text.matchAll(pattern)) {
    const value = match[2].trim();
    const start = match.index! + match[1].length + match[2].indexOf(value);
    const end = start + value.length;
    if ((value.match(/\p{L}/gu) ?? []).length < 2 || NOT_MERCHANT.test(value) ||
        /\b(?:your|yours|please)\b/iu.test(value) || /^[A-Z]{2}\d[A-Z\d ]{6,}$/iu.test(value) ||
        moneySpans.some((span) => start < span.end && end > span.start)) continue;
    observations.push({ value, span: { start, end } });
  }
  return resolve(observations);
};

const instrumentFields = (text: string, moneySpans: readonly SourceSpan[]): UniversalField<UniversalInstrument> => {
  const observations: Observation<UniversalInstrument>[] = [];
  // Card and account nouns and their "ending in" phrases in the languages the
  // universal reader supports: "carte se terminant par 4821", "tarjeta
  // terminación 4821", "Karte endet auf 4821", "Visa ending in 4821".
  const pattern = /(?:^|[^\p{L}\p{N}])(card|account|a\/?c|wallet|visa|mastercard|carte|tarjeta|carta|cart[aã]o|karte|κ[άα]ρτα|карт[аеуы]|compte|cuenta|conta|konto|conto|rekening|λογαριασμ[όο]ς?|сч[её]т|بطاق[ةه](?:ك)?|حساب(?:ك)?|محفظ[ةه](?:ك)?)\s*(?:(?:ending(?:\s+(?:in|with))?|no\.?|number|last\s*4|se\s+terminant\s+par|terminant\s+par|terminad[ao]\s+en|terminaci[oó]n|final|endet\s+auf|endend\s+auf|eindigend\s+op|n[°º]|nr\.?|رقم|المنتهية|المنتهيه|تنتهي(?:\s+بـ?)?|ينتهي(?:\s+بـ?)?)\s*)?[:#-]?\s*([\dXx*•·-]{2,40}(?:[ \t]+[\dXx*•·-]{1,40}){0,7})(?![\p{L}\p{N}]|[ \t]+[\dXx*•·-])/giu;
  // Local labels require a visible mask or explicit ending phrase. Reject
  // tails inside prices, dates, longer IDs or a separate money field.
  // Spaces, dashes and invisible format controls can separate groups of a
  // single masked number. A newline still starts a separate alert field.
  const localTailContinuation = /^(?:[\p{L}\p{M}_]|[\p{Zs}\p{Cf}\p{Pd}\t−]*(?:[\p{N}*•·xX]|[.,٫/]\p{Cf}*\p{N}))/u;
  const addLocalTail = (end: number, kind: 'card' | 'account') => {
    const start = end - 4;
    if (localTailContinuation.test(text.slice(end)) ||
      moneySpans.some(span => start < span.end && end > span.start)) return;
    observations.push({ value: { kind, last4: text.slice(start, end) }, span: { start, end } });
  };
  const maskedInstrument = /(?<![\p{L}\p{M}\p{N}_])(?:(kort|kaart|met\s+(?:bank)?pas|kart[ąa]|kart\s+no\.?|картка|ბარათი|कार्ड|কার্ড|કાર્ડ|കാർഡ്|บัตร|카드|کارت)|(λογαριασμο[ύυ]|рахунок|рахунку|rachunek|rachunku|ანგარიში|खाता|হিসাব|บัญชี|계좌))\s*[:#]?\s*[*•·xX]{1,12}\s*\d{4}/giu;
  for (const match of text.matchAll(maskedInstrument)) {
    addLocalTail(match.index! + match[0].length, match[1] ? 'card' : 'account');
  }
  // Portuguese names the ending explicitly. Turkish places the masked
  // digits before “nolu kartınızdan” (from your card numbered …).
  const endingCard = /(?<![\p{L}\p{M}\p{N}_])com\s+cart[aã]o\s+terminado\s+em\s+\d{4}/giu;
  const numberedCard = /(?<![\p{L}\p{M}\p{N}_*•·-])[*•·xX]{1,12}[ \t]*\d{4}(?=\s+nolu\s+kart(?:[ıi]n[ıi]z(?:dan|la|[ıi]n)?)?(?![\p{L}\p{M}\p{N}_]))/giu;
  for (const cardPattern of [endingCard, numberedCard]) {
    for (const match of text.matchAll(cardPattern)) addLocalTail(match.index! + match[0].length, 'card');
  }
  // Turkish names the tail first: "4821 ile biten kartınızla".
  const tailFirst = /(?<![\p{L}\p{N}])(\d{4})\s+ile\s+biten\s+(kart|hesab)/giu;
  for (const match of text.matchAll(tailFirst)) {
    const start = match.index!;
    if (moneySpans.some((span) => start < span.end && start + 4 > span.start)) continue;
    observations.push({ value: { kind: /kart/iu.test(match[2]) ? 'card' : 'account', last4: match[1] }, span: { start, end: start + 4 } });
  }
  for (const match of text.matchAll(pattern)) {
    const label = match[1].toLocaleLowerCase();
    const kind: UniversalInstrument['kind'] = /card|visa|mastercard|cart|tarjeta|karte|κ[άα]ρτα|карт|بطاق/u.test(label) ? 'card'
      : /wallet|محفظ/u.test(label) ? 'wallet' : 'account';
    let identifier = match[2];
    let end = match.index! + match[0].length;
    // A mask-only card field followed by an explicit fractional price is not
    // a partial PAN: "Card XXX 250.00 AED purchase" has no visible card tail.
    // Keep its mask span, but never consume the integer part of that price.
    const numericTail = /\d+$/u.exec(identifier);
    const mask = numericTail ? identifier.slice(0, numericTail.index) : '';
    if (kind === 'card' && numericTail && /[ \t]$/u.test(mask) &&
      /^[Xx*•·-]+(?:[ \t]+[Xx*•·-]+)*$/u.test(mask.trim()) && /^[.,٫]\d/u.test(text.slice(end)) &&
      moneySpans.some(span => span.start === end - numericTail[0].length && span.end > end)) {
      identifier = mask.trimEnd();
      end -= match[2].length - identifier.length;
    }
    const groups = identifier.split(/[ \t]+/u);
    const validGroups = groups.length === 1 || groups.every((group) => /^[\dXx*•·]{4}$/u.test(group));
    const last4 = validGroups ? identifier.match(/(\d{4})$/u)?.[1] ?? null : null;
    observations.push({ value: { kind, last4 }, span: { start: end - (last4?.length ?? identifier.length), end } });
  }
  return resolve(observations);
};

export function extractUniversalFields(
  source: string,
  context: UniversalParseContext = {},
  moneySpans: readonly SourceSpan[] = [],
): Pick<UniversalBankEvent, 'merchant' | 'transactionDate' | 'dueDate' | 'statementDate' | 'instrument'> {
  if (source.length > 4096) return {
    merchant: missingUniversalField('input-too-long'),
    transactionDate: missingUniversalField('input-too-long'),
    dueDate: missingUniversalField('input-too-long'),
    statementDate: missingUniversalField('input-too-long'),
    instrument: missingUniversalField('input-too-long'),
  };
  const text = normalizeAlertText(source);
  return {
    merchant: merchantFields(text, moneySpans),
    ...extractUniversalDates(text, context, moneySpans),
    instrument: instrumentFields(text, moneySpans),
  };
}
