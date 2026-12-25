/**
 * What a bank's app writes above its notice: "Transaction alert", "Movimiento en tu cuenta", "Biến động số dư". Such a
 * heading tells neither what happened nor which way the money went, and read as the beginning of the sentence it
 * misleads: "Movimiento en tu cuenta Has pagado 45,60 €" sounds like money that came into the account.
 *
 * "Card payment", "Money received", "Payment declined" do tell something. One word that is not listed here, and the
 * heading is read as before.
 */
const fold = (word: string): string => word.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const words = (list: string): ReadonlySet<string> => new Set(list.split(/\s+/u).filter(Boolean).map(fold));

/** The words that announce a notice, a movement or a message. */
const NOTICES = words(`
  transaction transactions txn activity movement movements alert alerts notification notifications notice update updates info information message
  kontobewegung kontobewegungen kontoumsatz kartenumsatz kontowecker kontoalarm kreditkartenumsatz umsatz umsätze umsatzbenachrichtigung umsatzmeldung transaktion transaktionen buchung benachrichtigung mitteilung nachricht hinweis kontoinformation
  mouvement mouvements opération opérations alerte alertes avis activité
  movimiento movimientos operación operaciones transacción transacciones aviso avisos alerta alertas notificación notificaciones información mensaje actividad
  movimento movimentos movimentação movimentações operação operações transação transacção transações notificação informação mensagem atividade
  movimenti operazione operazioni transazione transazioni avviso avvisi notifica notifiche informazione messaggio moviment moviments operació avís notificació
  transactie transacties mutatie mutaties melding meldingen bericht notificatie rekeninginformatie
  powiadomienie powiadomienia transakcja transakcje transakcji operacja operacje operacji komunikat informacja zmiana salda
  pohyb pohyby transakce transakcia transakcie upozornění upozornenie oznámení oznámenie zpráva správa informace informácia
  számlamozgás tranzakció tranzakciók értesítés értesítő üzenet művelet egyenlegváltozás
  tranzacție tranzacții tranzacția notificare notificări alertă informare mesaj operațiune mișcare
  transaktioner transaksjon transaksjoner kontohändelse händelse kontobevægelse bevægelse kontobevegelse bevegelse besked varsel varsling meddelelse avisering notis notifikation
  tapahtuma tilitapahtuma korttitapahtuma ilmoitus viesti færsla tilkynning hreyfing
  συναλλαγή συναλλαγές κίνηση κινήσεις ειδοποίηση ενημέρωση μήνυμα
  hareketi hareket hareketleri hareketiniz işlem işlemi işleminiz işlemler bildirimi bildirim bildirimleri bilgilendirme bilgi bilgisi uyarı uyarısı mesaj
  операция операции транзакция транзакции уведомление уведомления оповещение информация сообщение движение движения изменение баланса
  операція операції транзакція транзакції сповіщення повідомлення рух інформація зміна балансу
  известие известия съобщение obavijest obavijesti obaveštenje obavještenje obvestilo obvestila transakcija transakcije promet promjena promena sprememba stanja poruka известување трансакција обавештење промена
  pranešimas operacija paziņojums darījums teavitus tehing njoftim transaksion
  notifikasi pemberitahuan informasi transaksi mutasi makluman maklumat aktiviti aktivitas transaksyon abiso taarifa muamala arifa
  إشعار إشعارات تنبيه تنبيهات رسالة معاملة معاملات عملية حركة حركات إخطار معلومات اعلان اطلاعیه تراکنش گردش اطلاع
  התראה התראות הודעה הודעות תנועה תנועות פעולה פעילות עדכון
  सूचना अलर्ट लेनदेन लेन-देन अपडेट বিজ্ঞপ্তি লেনদেন แจ้งเตือน แจ้งเตือนธุรกรรม แจ้งเตือนรายการ แจ้งเตือนบัญชี ธุรกรรม รายการ ความเคลื่อนไหว ความเคลื่อนไหวบัญชี ข้อความ`);
/** The account or the card a notice is about. */
const HOLDERS = words(`
  account accounts acct card cards konto kontos kontot kontoen kontol karte karten kreditkarte debitkarte girocard compte comptes carte cuenta cuentas tarjeta tarjetas conta contas cartão cartões conto conti carta carte targeta
  rekening betaalrekening spaarrekening pas betaalpas kaart rachunek rachunku rachunkach koncie konta karta karty karcie kartą účet účtu účte účtě kartě kartou számla számlán számláján kártya bankkártya cont contul card cardul
  kort kortet kortti kortilla tili tilillä tililläsi reikningi λογαριασμός λογαριασμού λογαριασμό λογαριασμόσ κάρτα κάρτας hesap hesabı hesabınız hesabınızda hesabınızdaki hesabında kart kartı kartınız kartınızda
  счет счёт счету счёту счете счёте карта карте карты картой рахунок рахунку рахунком картка картці карткою сметка сметката račun računu računa kartica kartici karticom рачун
  sąskaita sąskaitos sąskaitoje konts kontā konta llogaria llogarinë akaun kartu kad akaunti
  حساب حسابك حسابكم الحساب بطاقة بطاقتك البطاقة کارت اکاؤنٹ חשבון חשבונך בחשבון בחשבונך כרטיס בכרטיס בכרטיסך खाता खाते অ্যাকাউন্ট บัญชี บัตร`);
/** The small words between them. */
const FILLERS = words(`
  a an the on in for of to and your you have new latest recent bank banking details important
  neue neuer neues neuen auf ihrem ihrer ihr deinem deiner dein im zu zum zur eine ein der die das am
  nouveau nouvelle nouveaux nouvelles sur votre vos ton ta tes le la les du de des un une bancaire
  nuevo nueva nuevos nuevas en tu tus su sus del el los las al una bancario bancaria novo nova novas no na nos nas em da do dos das sua seu bancária bancario
  nuovo nuova nuovi sul sulla sui di tuo tua il lo per corrente nou teu compte
  nieuwe nieuw op van je jouw uw het een nowa nowe nowy twoim twojej twojego twój o z w nová nové nový vašem vašom vašej vaší tvém új noua nouă pe tău dumneavoastră
  ny nytt nya nye på din dit ditt från uusi ný á νέα νέο στον στο σας σου του της yeni bankacılık mobil
  новая новое новый новые по на вашему вашей вашем нова нове новий за вашому коштів ви вашата вашия novi novo po vašem vašoj
  nauja jauns uus i ri në baru anda pada di bagong sa iyong ang mpya yako ya kwenye
  جديدة جديد على في حسابي مالية بنكية مصرفية جدید شما חדשה חדש שלך על में आपके आपका नया नई ใหม่ ของคุณ`);

/** Words of an app's name that tell a side when they stand alone: "Crédit Mutuel" over "Crédit sur votre compte". */
const SIDES = words(`credit credits crédit crédits crédito créditos credito crediti krediti kredit kredīt debit debits débit débits débito débitos debito
  money cash pay pays paid payment payments pago pagos pagar pagamento pagamenti paiement zahlung transfer transfers send receive received geld argent dinero dinheiro denaro`);

/** Scripts that put no space between their words. */
const UNSPACED = /^(?:交易|账户|帳戶|账务|帳務|账单外|动账|動帳|变动|變動|入账外|通知|提醒|信息|訊息|消息|提示|银行卡|信用卡|余额|餘額|资金|資金|您的|您有|新的|新|一笔|一筆|的|お知らせ|お取引|取引|入出金|明細|カード|口座|ご連絡|速報|メッセージ|新しい|の|알림|거래|입출금|내역|안내|계좌|카드|새로운|새|변동|메시지|[\s:：-])+$/u;
/** "thông báo biến động số dư": every syllable stands alone, so the whole phrase is looked for. */
const VIETNAMESE = /^(?:(?:th[ôo]ng\s+b[áa]o|bi[ếe]n\s+[đd][ộo]ng(?:\s+s[ốo]\s+d[ưu])?|s[ốo]\s+d[ưu]|giao\s+d[ịi]ch|t[àa]i\s+kho[ảa]n|th[ẻe]|c[ủu]a|b[ạa]n|qu[ýy]\s+kh[áa]ch|tr[êe]n|m[ớo]i|tin\s+nh[ắa]n)[\s:.-]*)+$/iu;
/** "… cuenta *1234", "… account ending 1234": whose money it is about, and worth reading. */
const OWN_DIGITS = /(?<!\p{L})(\p{L}+)[\s:.]*(?:(?:ending|terminada|terminado|final|finale|se\s+terminant)(?:\s+(?:in|with|en|con|par|em))?\s*)?(?:n[r°ºo]\.?\s*)?([*•●·xX.…#]*\s?\d{2,6})$/u;

/** "Debit card", "carte de crédit", "kredi kartı": the kind of card, and no debit or credit. */
const CARD_KINDS = /(?<!\p{L})(?:debit|credit)\s+(?=cards?(?!\p{L}))|(?<=(?<!\p{L})(?:carte|tarjeta|cart[ãa]o|carta|targeta))\s+d[ei]\s+(?:cr[ée]dit[oi]?|d[ée]bit[oi]?)(?!\p{L})|(?<!\p{L})(?:kredi|banka)\s+(?=kart)/giu;

/** "Transaction Alert for JANE DOE": the reader's own name, and no shop. */
const ADDRESSED = /^(\S.*?)\s+(?:for|FOR|para|PARA|pour|per|f[üu]r|voor|f[öo]r|til|dla)\s+\p{Lu}[\p{L}\p{M}'’.-]*(?:\s+\p{Lu}[\p{L}\p{M}'’.-]*){1,4}$/u;
const ANNOUNCES = /(?<!\p{L})(?:alerts?|notifications?|notices?|alertas?|avisos?|notificaci[óo]n|notifica[çc][ãa]o|avis|notifica|avviso|benachrichtigung|melding)(?!\p{L})/iu;

const partsOf = (text: string): string[] => text.split(/[\s:;,.!|/()–—-]+/u)
  .map((part) => fold(part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, ''))).filter(Boolean);

/** What of a notice's title belongs to the message under it: all of it, nothing (it is the app's own name, or a mere heading), or the reader's own account. */
export function readNoticeTitle(title: string, app = ''): string {
  const name = partsOf(app); const own = new Set(name);
  if (title.trim() === app.trim()) return '';
  const addressed = ADDRESSED.exec(title.trim());
  if (addressed && ANNOUNCES.test(addressed[1]) && readNoticeTitle(addressed[1], app) === '') return '';
  const plain = title.normalize('NFC').replace(CARD_KINDS, ' ').trim();
  const digits = OWN_DIGITS.exec(plain);
  const holder = digits && HOLDERS.has(fold(digits[1])) ? `${digits[1]} ${digits[2].trim()}` : '';
  const heading = holder ? plain.slice(0, digits!.index).trim() : plain;
  const nothingElse = (): boolean => {
    if (!heading) return false;
    if (UNSPACED.test(heading) || VIETNAMESE.test(heading)) return true;
    let announced = !!holder; const parts = partsOf(heading);
    for (const [at, word] of parts.entries()) {
      // "Crédit Mutuel" is the app; its "crédit" alone is money that came in.
      const itsName = own.has(word) && (!SIDES.has(word) || name.some((part, i) => part === word &&
        ((i > 0 && at > 0 && name[i - 1] === parts[at - 1]) || (i + 1 < name.length && name[i + 1] === parts[at + 1]))));
      if (itsName || NOTICES.has(word) || HOLDERS.has(word)) announced = true;
      else if (!FILLERS.has(word)) return false;
    }
    return announced;
  };
  return nothingElse() ? holder : title;
}

/**
 * The same for a notice that arrives as one text with its heading on the first line: what to read of it, and the line
 * above when that is neither a heading nor an app that holds money ("Tesco", "Sam", "Daily Mail").
 */
export function noticeParts(notice: string, holdsMoney: (name: string) => boolean = () => false): { text: string; above: string | null } {
  const [, title, text] = /^\s*([^\n]+?)[ \t]*\n\s*(\S[\s\S]*)$/u.exec(notice) ?? [];
  if (!title) return { text: notice, above: null };
  // "DKB" over "24,99 € bei REWE": the bank, and no shop. What follows may have a heading of its own. "楽天カード" over
  // "490円 …" is all that tells of a card, and is read.
  if (holdsMoney(title)) return { text: /カード|信用卡/u.test(title) ? notice : noticeParts(text).text, above: null };
  const heading = readNoticeTitle(title);
  return heading === title ? { text: notice, above: title } : { text: heading ? `${heading}: ${text}` : text, above: null };
}
export const withoutNoticeHeading = (notice: string): string => noticeParts(notice).text;
