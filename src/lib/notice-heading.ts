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
const UNSPACED = /^(?:交易|账户|帳戶|账务|帳務|账单外|动账|動帳|变动|變動|入账外|通知|提醒|信息|訊息|消息|提示|银行卡|信用卡|余额|餘額|资金|資金|您的|您有|新的|新|一笔|一筆|的|からの|お知らせ|お取引|取引|入出金|明細|カード|口座|ご連絡|速報|メッセージ|新しい|の|알림|거래|입출금|내역|안내|계좌|카드|새로운|새|변동|메시지|[\s:：-])+$/u;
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
  // "Thông báo BIDV", "招商银行通知": what the title says beside the app's own name.
  const beside = app.trim() && heading.toLowerCase().includes(app.trim().toLowerCase()) ? heading.slice(0, heading.toLowerCase().indexOf(app.trim().toLowerCase())) + heading.slice(heading.toLowerCase().indexOf(app.trim().toLowerCase()) + app.trim().length)
    : name.length ? heading.split(/\s+/).filter((word) => { const parts = partsOf(word); return !parts.length || !parts.every((part) => own.has(part)); }).join(' ') : heading;
  const nothingElse = (): boolean => {
    if (!heading) return false;
    if (UNSPACED.test(heading) || VIETNAMESE.test(heading) || UNSPACED.test(beside.trim()) || VIETNAMESE.test(beside.trim())) return true;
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
 * Words over a notice that tells of no payment, whatever sum and name stand below: a budget, a goal, a reminder, a request, an offer, a
 * voucher, a new payee, a limit, a price, a dispute, a statement. Read only in a title: in a sentence behind a payment they mean nothing.
 */
const NO_PAYMENT_WORDS = `
  budget budgets goal goals reminder reminders request requests requested requesting offer offers voucher vouchers coupon coupons survey quote quotes shipped dispatched delivered beneficiary beneficiaries recipient recipients created
  replacement reissued dispute disputes disputed complaint complaints limit limits threshold forecast upcoming scheduled overdue unpaid outstanding minimum eligible preapproved insights challenge suspicious unusual verify verification
  attempt attempted blocked locked expired expiring expires activated enrolled login password proposal application appointment renewal
  sparziel ziel ziele budgetwarnung erinnerung zahlungserinnerung anfrage anforderung zahlungsanforderung zahlungsanfrage geldanforderung angefordert angebot angebote kreditangebot gutschein gutscheine umfrage versandt verschickt zugestellt empfänger zahlungsempfänger eingerichtet angelegt beantragt
  bestellt geändert änderung anpassung gebührenänderung ersatzkarte reklamation beanstandung widerspruch kreditlimit kartenlimit verfügungsrahmen kreditrahmen prognose anstehend anstehende geplant geplante demnächst überfällig überfällige mindestbetrag kontoauszug verdächtig verdächtige ungewöhnlich
  ungewöhnliche bestätigen freigeben versuch gesperrt abgelaufen aktiviert registriert antrag vorschlag kündigung
  objectif objectifs rappel demande demandé demandée offre offres coupons sondage expédié expédiée bénéficiaire bénéficiaires créé créée remplacement réclamation contestation litige plafond limite prévision prévu prévue retard impayé impayée relevé suspect suspecte
  inhabituel inhabituelle vérification vérifier tentative bloqué bloquée expiré expirée proposition éligible préapprouvé
  presupuesto objetivo meta recordatorio solicitud solicitado solicitada oferta ofertas cupón cupones encuesta beneficiario beneficiaria creado creada configurado configurada reemplazo reposición reclamación reclamo disputa límite límites cotización precio precios previsto prevista programado programada
  vencido vencida mínimo extracto sospechoso sospechosa inusual verificar verificación intento bloqueado bloqueada vencimiento activado activada propuesta preaprobado preaprobada
  orçamento lembrete solicitação cupom cupão cupões pesquisa favorecido beneficiário criado criada cadastrado cadastrada substituição contestação reclamação limites cotação previsto agendado agendada vencido vencida atrasado atrasada atraso extrato suspeito suspeita incomum verificação tentativa
  ativado ativada proposta preaprovado
  obiettivo promemoria richiesta richiesto offerta offerte sondaggio spedito spedita creato creata impostato impostata sostitutiva sostituzione contestazione massimale quotazione programmato programmata scaduto scaduta insoluto minimo sospetto sospetta insolito insolita verifica tentativo
  bloccato bloccata attivato attivata preapprovato preapprovata
  spaardoel doel budgetwaarschuwing herinnering betalingsherinnering verzoek betaalverzoek betalingsverzoek aangevraagd aanbod aanbieding kortingscode tegoedbon enquête begunstigde ontvanger ingesteld aangemaakt tariefwijziging wijziging gewijzigd vervangende klacht betwisting geschil limiet bestedingslimiet
  prijs prijzen verwacht verwachte gepland geplande binnenkort achterstallig openstaand openstaande afschrift rekeningoverzicht verdacht verdachte ongebruikelijke poging geblokkeerd verlopen geactiveerd voorstel
  sparmål påminnelse betalningspåminnelse begäran begärd förfrågan betalningsbegäran erbjudande erbjudanden låneerbjudande kupong rabattkod undersökning mottagare skapad skapat upplagd ändring ändrade avgiftsändring ersättningskort tvist gräns kreditgräns beloppsgräns kortgräns prognos kommande planerad
  planerade förfallen förfallna obetald obetalda lägsta kontoutdrag misstänkt ovanlig verifiera försök spärrat spärrad aktiverat förslag ansökan
  budsjett budsjettvarsel sparemål betalingspåminnelse forespørsel betalingsforespørsel forespurt tilbud lånetilbud rabattkode undersøkelse mottaker opprettet endring endret gebyrendring erstatningskort reklamasjon grense kredittgrense beløpsgrense kommende planlagt forfalt ubetalt minimumsbeløp kontoutskrift
  mistenkelig uvanlig forsøk sperret aktivert forslag søknad
  budgetadvarsel opsparingsmål påmindelse betalingspåmindelse anmodning betalingsanmodning anmodet kupon værdikupon rabatkode undersøgelse modtager oprettet ændring ændret gebyrændring indsigelse grænse kreditgrænse beløbsgrænse forfalden kontoudtog mistænkelig usædvanlig forsøg spærret aktiveret ansøgning
  budjetti budjettivaroitus säästötavoite tavoite muistutus maksumuistutus maksupyyntö pyyntö pyydetty tarjous tarjoukset lainatarjous kuponki etukuponki kysely saaja vastaanottaja luotu muutos hinnastomuutos korvaava reklamaatio kiista luottoraja korttiraja hinta tuleva tulossa erääntynyt maksamaton
  vähimmäismaksu tiliote epäilyttävä epätavallinen estetty vanhentunut aktivoitu ehdotus hakemus
  budżet budżetowy przypomnienie prośba wniosek ankieta odbiorca odbiorcę odbiorcy utworzono utworzone zastępcza zastępczą reklamacja ceny nadchodząca nadchodzące nadchodzący zaplanowana zaplanowane zaplanowany planowana planowane zaległa zaległość zaległości minimalna wyciąg podejrzana podejrzany
  nietypowa nietypowy próba zablokowana zablokowano wygasła aktywowano aktywowana propozycja
  rozpočet upomínka připomínka připomenutí žádost nabídka kupón průzkum příjemce příjemci zřízen založen vytvořen náhradní reklamace prognóza nadcházející plánovaná plánovaný dlužná nedoplatek minimální výpis podezřelá podezřelý neobvyklá pokus zablokována zablokovaná vypršela aktivována návrh
  cieľ upomienka pripomienka žiadosť ponuka prieskum príjemca zriadený vytvorený náhradná reklamácia nadchádzajúca nedoplatok minimálna podozrivá podozrivý vypršala aktivovaná
  költségkeret megtakarítási emlékeztető kérés kérelem ajánlat utalvány felmérés kedvezményezett létrehozva díjváltozás pótkártya reklamáció hitelkeret árfolyam közelgő esedékes tervezett elmaradt minimális kivonat számlakivonat gyanús szokatlan kísérlet letiltva aktiválva javaslat igénylés
  buget obiectiv reamintire memento solicitare solicitată solicitat cerere ofertă oferte sondaj beneficiar creat creată înlocuire reclamație contestație dispută limită limita viitoare programată programat planificată scadentă scadent restantă restant restanță minimă suspectă neobișnuită încercare blocat blocată
  expirat activat propunere
  proračun budžet cilj podsjetnik podsetnik opomnik zahtjev zahtev zahtevek ponuda anketa primatelj primalac prejemnik kreiran otvoren odprt ustvarjen zamjenska zamenska nadomestna reklamacija prigovor tečaj cijena cijene nadolazeće nadolazeći predstojeće predstojeći prihajajoče zakazano zakazan planirano dospjelo
  dospelo zapadlo zakašnjelo minimalni izvadak izvod izpisek sumnjiva sumnjiv neobična neobičajna pokušaj poskus blokirana istekla aktivirana prijedlog predlog
  biudžetas biudžeto tikslas priminimas prašymas pasiūlymas kuponas apklausa gavėjas sukurtas pakaitinė pretenzija ginčas limitas kaina būsimas planuojamas suplanuotas pradelstas vėluojantis minimalus minimali išrašas įtartina įtartinas neįprasta bandymas užblokuota aktyvuota
  budžets budžeta atgādinājums pieprasījums piedāvājums kupons aptauja saņēmējs izveidots aizvietojošā strīds limits gaidāmais plānotais kavēts kavētais minimālais izraksts aizdomīgs aizdomīga neparasts mēģinājums bloķēta aktivizēta
  eelarve eesmärk meeldetuletus taotlus taotletud pakkumine laenupakkumine kupong küsitlus loodud asenduskaart pretensioon vaidlus limiit eelseisev planeeritud võlgnevus miinimum väljavõte kahtlane ebatavaline katse blokeeritud aktiveeritud ettepanek
  προϋπολογισμός προϋπολογισμού στόχος στόχου υπενθύμιση αίτημα προσφορά κουπόνι έρευνα δικαιούχος δημιουργήθηκε αντικατάστασης παράπονο αμφισβήτηση όριο τιμής προγραμματισμένη επερχόμενη ληξιπρόθεσμη ληξιπρόθεσμο ελάχιστη εκκαθαριστικό ύποπτη ύποπτο ασυνήθιστη απόπειρα ενεργοποιήθηκε πρόταση
  бюджет бюджета цель цели напоминание запрос заявка предложение купон промокод опрос получатель подключён подключен настроен создан создано перевыпуск претензия спор лимит лимита цена цены предстоящий предстоящая предстоящее запланирован запланировано запланированный просрочен просрочена просрочено
  просроченный просроченная просрочка задолженность минимальный выписка подозрительная подозрительный необычная попытка заблокирована заблокирован активирована
  ціль нагадування запит пропозиція опитування отримувач отримувача підключено налаштовано створено перевипуск претензія спір ліміт ліміту ціна майбутній майбутня запланований заплановано прострочений прострочена прострочення заборгованість мінімальний виписка підозріла підозрілий незвична спроба заблоковано
  заблокована активовано бюджэт мэта напамін запыт прапанова атрымальнік перавыпуск ліміт цана запланаваны пратэрмінаваны выпіска падазроная
  цел напомняне искане заявено оферта ваучер анкета получател създадено създаден заместваща рекламация оспорване предстоящо предстоящ планирано планиран просрочие минимална извлечение подозрителна подозрителен необичайна опит блокирана изтекла предложение буџет потсетник подсетник барање захтев понуда примач прималац
  креиран заменска приговор закажано доспеано извод сомнителна сумњива обид
  мақсат сұрау сұраныс ұсыныс алушы тапсырыс бағам баға алдағы жоспарланған кешіктірілген қарыз минималды үзінді күдікті бұғатталды максат суроо сунуш алуучу буйрутма баасы карыз шектүү
  bütçe hedef hedefine hatırlatma hatırlatması talep talebi teklif teklifi kupon anket alıcı oluşturuldu tanımlandı değişikliği itiraz şikayet limiti fiyat yaklaşan planlanan gecikmiş geciken vadesi asgari ekstre ekstresi şüpheli olağandışı doğrulama deneme bloke engellendi aktifleştirildi başvuru başvurunuz
  büdcə hədəf hədəfinə xatırlatma sorğu tələb təklif təklifi yaradıldı mübahisə məzənnə qiymət planlaşdırılmış çıxarış şübhəli cəhd bloklandı byudjet maqsad eslatma so'rov taklif oluvchi yaratildi narx rejalashtirilgan qarzdorlik ko'chirma shubhali urinish bloklandi
  תקציב יעד תזכורת בקשה בקשת הצעה הצעת קופון שובר סקר מוטב הוקמה חלופי תלונה ערעור מסגרת תקרה מחיר מתוכנן מתוכננת עתידי עתידית באיחור פיגור מינימום חשוד חשודה חריגה אימות ניסיון נחסם נחסמה
  ميزانية الميزانية هدف الهدف تذكير طلب عرض عروض قسيمة كوبون استبيان مستفيد المستفيد إنشاء بديلة شكوى اعتراض نزاع حد الحد سعر السعر الأسعار قادم قادمة مجدول مجدولة متأخر متأخرة مستحق مستحقة الأدنى كشف مشبوهة مشبوه محاولة محظورة
  بودجه یادآوری درخواست پیشنهاد کوپن نظرسنجی گیرنده ایجاد جایگزین شکایت اعتراض سقف نرخ قیمت معوق سررسید حداقل صورتحساب مشکوک تلاش مسدود بجٹ ہدف یاددہانی پیشکش واؤچر متبادل تنازعہ حد
  बजट लक्ष्य अनुस्मारक रिमाइंडर अनुरोध प्रस्ताव ऑफर ऑफ़र वाउचर कूपन सर्वेक्षण लाभार्थी शिकायत विवाद सीमा लिमिट मूल्य आगामी निर्धारित बकाया अतिदेय न्यूनतम संदिग्ध असामान्य बजेट विनंती व्हाउचर तक्रार मर्यादा थकीत किमान संशयास्पद सम्झना अफर भाउचर प्राप्तकर्ता गुनासो शंकास्पद
  বাজেট লক্ষ্য রিমাইন্ডার অনুরোধ প্রস্তাব অফার ভাউচার কুপন প্রাপক বেনিফিশিয়ারি অভিযোগ বিরোধ সীমা লিমিট মূল্য আসন্ন নির্ধারিত বকেয়া সর্বনিম্ন স্টেটমেন্ট সন্দেহজনক চেষ্টা
  பட்ஜெட் இலக்கு நினைவூட்டல் கோரிக்கை சலுகை வவுச்சர் கூப்பன் பயனாளி புகார் வரம்பு விலை நிலுவை குறைந்தபட்ச బడ్జెట్ లక్ష్యం రిమైండర్ అభ్యర్థన ఆఫర్ వోచర్ లబ్ధిదారు ఫిర్యాదు పరిమితి బకాయి కనీస ಬಜೆಟ್ ಗುರಿ ಜ್ಞಾಪನೆ ವಿನಂತಿ ಆಫರ್ ವೋಚರ್ ಫಲಾನುಭವಿ ದೂರು ಮಿತಿ ಬಾಕಿ ಕನಿಷ್ಠ
  ബജറ്റ് ലക്ഷ്യം ഓർമ്മപ്പെടുത്തൽ അഭ്യർത്ഥന ഓഫർ വൗച്ചർ ഗുണഭോക്താവ് പരാതി പരിധി കുടിശ്ശിക બજેટ લક્ષ્ય રીમાઇન્ડર વિનંતી ઓફર વાઉચર લાભાર્થી ફરિયાદ મર્યાદા બાકી ન્યૂનતમ શંકાસ્પદ ਬਜਟ ਟੀਚਾ ਰੀਮਾਈਂਡਰ ਬੇਨਤੀ ਪੇਸ਼ਕਸ਼ ਵਾਊਚਰ ਲਾਭਪਾਤਰੀ ਸ਼ਿਕਾਇਤ ਸੀਮਾ ਬਕਾਇਆ ਸ਼ੱਕੀ
  අයවැය ඉලක්කය සිහිකැඳවීම ඉල්ලීම වවුචරය ප්‍රතිලාභියා පැමිණිල්ල සීමාව මිල හිඟ අවම
  anggaran bajet sasaran pengingat peringatan permintaan diminta penawaran tawaran baucar survei penerima dibuat pengganti gantian keluhan aduan sengketa pertikaian batas harga mendatang terjadwal dijadwalkan terlambat tertunggak tunggakan penyata mencurigakan percobaan cubaan diblokir disekat
  badyet paalala hiling kahilingan tatanggap kapalit reklamo presyo paparating lampas kahina-hinala bajeti lengo kikumbusho ombi ofa vocha kuponi mpokeaji malalamiko kikomo ijayo imepangwa jaribio
  በጀት የበጀት ግብ ማስታወሻ ጥያቄ ቅናሽ ቫውቸር ኩፖን ተቀባይ ቅሬታ ገደብ የዋጋ ያለፈ ዝቅተኛ አጠራጣሪ ሙከራ
  ბიუჯეტი ბიუჯეტის მიზანი შეხსენება მოთხოვნა შეთავაზება ვაუჩერი კუპონი მიმღები შეიქმნა საჩივარი დავა ლიმიტი კურსი ფასი ფასის დაგეგმილი ვადაგადაცილებული მინიმალური ამონაწერი საეჭვო მცდელობა
  բյուջե բյուջեի նպատակ նպատակը նպատակն հիշեցում հարցում առաջարկ վաուչեր կտրոն ստացող ստեղծված բողոք վեճ սահմանաչափ փոխարժեք գին գնի ծրագրված ժամկետանց նվազագույն քաղվածք կասկածելի փորձ
  buxhet buxheti objektiv objektivi kujtesë kërkesë ofertë sondazh përfitues zëvendësuese ankesë mosmarrëveshje çmim çmimi planifikuar vonuar minimale pasqyrë dyshimtë përpjekje bllokuar
  fjárhagsáætlun sparnaðarmarkmið sparnaðarmarkmiði markmið markmiði áminning beiðni tilboð lánatilboð afsláttarmiði könnun viðtakandi viðtakanda gjaldskrárbreyting kvörtun ágreiningur heimild úttektarheimild verð væntanleg væntanlegt vanskil lágmark yfirlit grunsamleg óvenjuleg tilraun læst
  төсөв зорилго зорилгод сануулга хүсэлт авагч гомдол хязгаар ханш хуулга сэжигтэй pressupost objectiu recordatori sol·licitud cupó beneficiari límit preu orzamento lembranza solicitude begroting doelwit versoek koepon klagte dispuut prys geskeduleer agterstallig verdagte
  miisaaniyad hadaf hadafka xusuusin codsi
  exceeded überschritten dépassé dépassée superado superada estourado ultrapassado superato superata overschreden överskriden overskredet ylittyi ylitetty przekroczony przekroczono překročen prekročený túllépve depășit надвишен превышен перевищено υπέρβαση premašen prekoračen presežen viršytas pārsniegts ületatud aşıldı
  wechselkurs wisselkoers valutakurs valuuttakurssi valuutakursi árfolyamfigyelő курсе курсу ισοτιμίας taux pénzkérés rahapalve geldverzoek unterwegs onderweg matkalla pakeliui yolda drodze leiðinni rrugë njiani жолда
  ajastettu ajastatud ütemezve ütemezett naplánována naplánovaná ieplānots načrtovano жоспарланды planlandı planlaşdırılıb dijadualkan iskedyul شیڈول تالیکا तालिकाबद्ध සැලසුම් ታቅዷል የታቀደ պլանավորված زمان‌بندی dagskrá
  almost nearly beinahe presque casi quase bijna nästan næsten nesten melkein lähes prawie téměř takmer majdnem aproape skoro peaaegu beveik gandrīz σχεδόν почти майже neredeyse deyarli næstum pothuajse
  თითქმის գրեթե כמעט تقريبا تقریبا लगभग প্রায় hampir malapit karibu mencapai tercapai dicapai erreicht målet célját célod célodat céljához tikslą tikslo tavoitteessa tavoitteesi tavoitteen tavoitteeseen целта στόχο цілі ціллю celu cieľu doelen obiettivi objetivos metas
  expire expira expirará expirera expiră caduca caducan caducará vencerá vencen scade scadrà scadono verloopt vervalt upphör udløber utløper umpeutuu vanhenee vanhentuu wygasa wygaśnie wygasną vyprší lejár istječe ističe poteče baigiasi baigsis beidzas beigsies aegub λήγει
  истекает истечёт истекут закінчується закінчиться спливає изтича истекува бітеді аяқталады doluyor bitiyor eriyor bitəcək tugaydi muddati skadon rennur լրանում იწურება გასდის תפוג יפוג ينتهي تنتهي ستنتهي منقضی মেয়াদ காலாவதி kedaluwarsa kadaluarsa berakhir tamat inaisha itaisha
  feedback valora califica calificar opinión opinion avalie avaliação évaluez évaluer notez bewerten bewerte bewertung beoordeel beoordeling betygsätt bedøm vurder vurdering arvioi arviosi oceń ohodnoťte értékelje evaluați ocijenite ocijeni ocenite įvertinkite novērtē hinnang αξιολογήστε
  оцените оцени оцініть оценете бағалаңыз бағалау değerlendirin değerlendirme qiymətləndirin baholang דרגו דירוג قيّم تقييم رأيك ارزیابی रेटिंग প্রতিক্রিয়া மதிப்பிடு penilaian tathmini գնահատեք սպասարկումը შეაფასეთ vlerësoni metið umsögn fjárhagsáætlunarviðvörun գերազանցված купоныңыздың
  estimated expected projected anticipated approximate erwartet erwartete geschätzt geschätzte voraussichtlich voraussichtliche estimé estimée attendu attendue estimado estimada esperado esperada aproximado aproximada stimato stimata atteso attesa geschat geschatte
  beräknad förväntad uppskattad anslått forventet beregnet estimeret arvioitu odotettu szacowana szacowany oczekiwana oczekiwany przewidywana przewidywany očekávaná očekávaný odhadovaná odhadovaný předpokládaná očakávaná očakávaný predpokladaná várható becsült estimată estimat așteptată așteptat
  очаквано очакван очаквана прогнозно ожидаемый ожидаемая ожидаемое предполагаемый предполагаемая предполагаемое расчётный ориентировочный ориентировочная очікуваний очікувана очікуване орієнтовний орієнтовна чаканы күтілетін болжамды күтүлгөн очекивана очекувано
  očekivana očekivano očekivani procijenjena procenjena predviđena predviđeno predviđeni pričakovano pričakovana predvideno predvidena numatomas numatoma laukiamas sagaidāmais paredzamais eeldatav oodatav hinnanguline αναμενόμενη αναμενόμενο εκτιμώμενη εκτιμώμενο
  beklenen tahmini gözlənilən təxmini kutilayotgan taxminiy pritshme pritshëm parashikuar áætluð áætlað хүлээгдэж тооцоолсон צפוי צפויה משוער משוערת קרוב קרובה הקרוב הקרובה متوقع متوقعة تقديري تقديرية موعد تخمینی بعدی
  अनुमानित संभावित अपेक्षित बाकी অনুমানিত সম্ভাব্য প্রত্যাশিত আনুমানিক বাকি perkiraan estimasi taksiran jangkaan dijangka inaasahan tinatayang makadirio yanayotarajiwa inayotarajiwa yajayo geskatte verwagte komende የሚጠበቅ სავარაუდო մոտավոր սպասվող
  מגבלה הגבלה कुपन ምንዛሪ reklamacji reklamácie pretenzijos pretenzijas претензии претензії шағым şikayət საჩივრის cilja cilju eesmärgil ግብዎ მიზან ვაუჩერ კუპონ قسيمت تبادلہ विनिमय විනිමය חליפין`;
const NO_PAYMENT = words(NO_PAYMENT_WORDS);
/** The same words as they are written, for scripts without capitals: their vowel signs tell words apart. */
const NO_PAYMENT_WRITTEN: ReadonlySet<string> = new Set(NO_PAYMENT_WORDS.normalize('NFC').split(/\s+/u).filter((word) => /[\p{Lo}\p{Script=Georgian}\p{Script=Armenian}]/u.test(word)));
const NO_PAYMENT_UNSPACED = new RegExp([
  /ngân\s+sách|dự\s+kiến|ước\s+tính|mục\s+tiêu|nhắc\s+(?:nhở|thanh\s+toán|nợ)|yêu\s+cầu|ưu\s+đãi|phiếu\s+(?:mua|quà)|khuyến\s+m[ãạ]i|khảo\s+sát|thụ\s+hưởng|người\s+nhận\s+mới|khiếu\s+nại|tra\s+soát|hạn\s+mức|tỷ\s+giá|quá\s+hạn|đến\s+hạn|tối\s+thiểu|sao\s+kê|đáng\s+ngờ|bất\s+thường|thẻ\s+thay\s+thế/,
  /งบประมาณ|โดยประมาณ|คาดว่า|คาดการณ์|เป้าหมาย|(?<!แจ้ง)เตือน|คำขอ|ขอเงิน|ขอคืน|ข้อเสนอ|โปรโมชั่น|คูปอง|แบบสำรวจ|ผู้รับใหม่|เพิ่มผู้รับ|ตั้งโอน|ตั้งรายการ|ร้องเรียน|โต้แย้ง|(?<!คืน|เข้า)วงเงิน|ราคา|อัตรา|ครบกำหนด|เกินกำหนด|ค้างชำระ|ขั้นต่ำ|ใบแจ้งยอด|สงสัย|ผิดปกติ|บัตรทดแทน/,
  /予算|見込|概算|推定|目標|リマインダー|請求(?!書(?:の)?(?:お)?(?:支)?払)|リクエスト|依頼|キャンペーン|クーポン|特典|アンケート|受取人|振込先|登録|設定|変更|改定|再発行|異議|苦情|限度額|利用枠|レート|価格|株価|予定|期日|期限|延滞|未払い|最低|不審|停止|ロック|有効化|申請|申込|申し出|見積/,
  /예산|예상|추정|목표|리마인더|요청|제안|쿠폰|혜택|설문|수취인|등록(?!금)|설정|변경|재발급|이의|민원|한도|환율|가격|시세|예정|기한|연체(?!료|이자)|미납|최소|명세서|의심|이상\s?거래|시도|정지|잠금|신청|견적/,
  /预算|預算|预计|預計|预估|預估|估算|目标|目標|请求|請求(?!書)|申请|申請|优惠|優惠|礼券|禮券|问卷|問卷|收款人|新增|已设置|已設定|调整|調整|补卡|補卡|换卡|換卡|投诉|投訴|争议|爭議|限额|限額|额度|額度|汇率|匯率|价格|價格|即将|即將|预定|預定|逾期(?!费|費|罚|罰|利息)|欠款|最低(?!结存费|結存費|结余费|結餘費)|可疑|异常|異常|验证|驗證|尝试|嘗試|冻结|凍結|锁定|鎖定|启用|啟用|满意度|滿意度/,
  /ဘတ်ဂျက်|ရည်မှန်းချက်|သတိပေး|တောင်းဆို|ကမ်းလှမ်း|ဘောက်ချာ|လက်ခံသူအသစ်|ကန့်သတ်|ဈေးနှုန်း|သံသယ|ថវិកា|គោលដៅ|រំលឹក|សំណើ|ការផ្តល់ជូន|គូប៉ុង|អ្នកទទួលថ្មី|បណ្តឹង|ហួសកំណត់|អប្បបរមា|សង្ស័យ|ງົບປະມານ|ເປົ້າໝາຍ|ຄຳຂໍ|ຂໍ້ສະເໜີ|ຄູປອງ|ຜູ້ຮັບໃໝ່|ວົງເງິນ|ລາຄາ|ເກີນກຳນົດ|ສົງໄສ/,
].map((part) => part.source).join('|'), 'iu');
/**
 * Words that only their accent or the next word tells from a payment or a shop: "payée" is paid and "prêt" a loan, "Dolce Vita", "Virgin Active",
 * "Leader Price", "Koray Spor" and "Raja" are names. Asked of a heading in small letters.
 */
const AS_WRITTEN = new RegExp([
  /(?<!\p{L})(?:payees?|ratings?|pre[țţ](?:ul|uri|urile)?|preços?|spór|cíle?|cél|mål|mērķ\p{L}*|livrée?s?|activée?s?|programmée?s?|quiz(?!\s+clothing))(?!\p{L})/u,
  /(?<!\p{L})(?:new|your|share|stock|target|lower|higher|subscription|plan|fuel)\s+prices?(?!\p{L})|(?<!\p{L})(?<!mr\.?\s)prices?\s+(?:alert|change|increase|rise|drop|update|watch|target|list|match|guarantee|is|are|has|have|went|goes|going)s?(?!\p{L})|^\P{L}*prices?\P{L}*$/u,
  /(?<!\p{L})prezz[oi]\s+(?:di|del|dell['’]|in|è|aggiornat|cambi|aument|ridott)|(?<!\p{L})(?:nuov[oi]|cambio|aumento|variazione|avviso|allerta)\s+(?:d[ie]l?\s+)?prezz[oi](?!\p{L})/u,
  /(?<!\p{L})pris(?:et|er|erna|erne)?(?!\p{L}|\s+(?:de|du|sur|en|par|au|à)(?!\p{L}))|(?<!\p{L})pris(?:[äæ]ndring|endring|h[öo]jning|økning|stigning)/u,
  /(?<!\p{L})(?:system|app|server|website|network|service|scheduled|planned)\s+maintenance(?!\p{L}|\s+(?:fee|charge))|^\P{L}*maintenance(?:\s+(?:notice|window|work|alert|update|tonight|tomorrow|on|at|from)(?!\p{L}).*)?\P{L}*$|(?<!\p{L})(?:system)?wartung(?:sarbeiten|sfenster)?(?!\p{L})/u,
  /(?<!\p{L})vita(?:t[aá]s?\p{L}*|tott|\s+(?:nyitva|megnyit|megny[íi]l|ind[uí]|lez[aá]r|[aá]llapot))/u,
  /(?<!\p{L})(?:hind\s+(?:muut|t[õo]us|lang)|(?:uus|aktsia)\s+hind(?!\p{L}))|(?<!\p{L})raja(?:n|si|nne)?\s+(?:ylit|muut|nost|laske|täyn|lähest)/u,
  /(?<!\p{L})frozen(?!\p{L}|\s+(?:foods?|yog|y(?!\p{L})|meat|fish|treat|dessert|custard))|(?<!\p{L})extras(?:ul)?\s+(?:de\s+)?cont(?!\p{L})|(?<!\p{L})cel(?!\p{L}|\.?\s?ro(?!\p{L}))/u,
  /(?<!\p{L})(?:alok\s+(?:na|sa|ng|para)|yedek\s+kart|cele\s+(?:oszcz|budż|finans)|kumbusho\s+la|una\s+deni|deni\s+(?:la|lako|langu|limebaki|lililo\p{L}+))|^\P{L}*deni\P{L}*$/u,
  /(?<!\p{L})vence(?:rá|n|rán)?\s+(?:el|en|em|hoy|hoje|mañana|amanhã|pronto|tu|su|seu|sua)(?!\p{L})|(?<!\p{L})(?:factura|fatura|recibo|pago|cuota|boleto|conta|plazo|prazo)\s+vence|^\P{L}*vence\P{L}*$/u,
  /(?<!\p{L})spor(?:u|y|n[aáeéyý])?\s+(?:o|je|byl|bol|otev|vyřeš|otvor|rieš|pokren|odpr|reš)|(?<!\p{L})had\s+(?:kad|kredit|harian|perbelanjaan|transaksi|pemindahan|pengeluaran)|(?<!\p{L})kad\s+had(?!\p{L})/u,
].map((part) => part.source).join('|'), 'u');
/** "Penerimaan dana" is money received, "купонный доход" income, "Minimarket" and "… Limited" are shops, "السكة الحديد" the railway, "مستحقات" what somebody was owed and gets. */
const NOT_SO = /^(?:penerimaan|купонн\p{L}*|kuponn\p{L}*|minimar\p{L}+|limited|ליעד\p{L}*|(?:ال)?حديد\p{L}*|(?:ال)?مستحقات\p{L}*)$/u;
/** The Croatian treasury collects taxes, a Malaysian town its assessment tax; "Budget Thuis" and "M-Budget" sell something; "si è verificata una spesa" says that it took place. */
const NAMED_SO = /(?<!\p{L})(?:državni\s+proračun|cukai\s+taksiran|meta\s+(?:ads?|platforms?|quest|pay)|budget\s+(?:thuis|energie|mobiel|alles|rent|petrol|pet|inn|truck|car|mobile)|m[\s-]budget|s[iì]\s+(?:è|é|e['’]?)\s+verificat[oaie])(?!\p{L})/gu;
/** A rate printed beneath a foreign purchase belongs to it; above a notice it is the news itself. */
const EXCHANGE_RATE = /exchange\s+rates?|wechselkurs|tipo\s+de\s+cambio|taux\s+de\s+change|taxa\s+de\s+c[âa]mbio|tass[oi]\s+di\s+cambio|wisselkoers|valut\p{L}*kurs|valuutakurs|valuuttakurs|valūtas\s+kurs|valiutos\s+kurs|curs\p{L}*\s+valutar|kurs\p{L}*\s+walut|směnn\p{L}+\s+kurz|výmenn\p{L}+\s+kurz|(?:deviza)?árfolyam|валутен\s+курс|курс(?:а|у|е)?\s+(?:валют|обмен)|о\s+курсе|про\s+курс|o\s+(?:tečaju|kursu)|menjaln\p{L}+\s+tečaj|валута\s+бағам|валютын\s+ханш|valyuta\s+(?:kursi|məzənnəsi)|məzənn|döviz\s+kuru|ισοτιμία|συναλλαγματικ|gengi|kurs\p{L}*\s+(?:e|i)\s+këmbimit|ვალუტის\s+კურს|փոխարժեք|שער\s+(?:חליפין|המטבע)|سعر\s+الصرف|نرخ\s+ارز|شرح\s+(?:تبادلہ|مبادلہ)|विनिमय\s+दर|মুদ্রার\s+হার|বিনিময়\s+হার|විනිමය\s+අනුපාත|மாற்று\s+விகித|อัตราแลกเปลี่ยน|tỷ\s+giá|(?:peringatan|notifikasi|info|update)\s+kurs|nilai\s+tukar|kadar\s+(?:tukaran|pertukaran)|palitan\s+ng\s+(?:pera|piso)|kiwango\s+cha\s+ubadilishaji|የምንዛሪ|汇率|匯率|為替|환율|ငွေလဲနှုန်း|អត្រាប្តូរប្រាក់|ອັດຕາແລກປ່ຽນ|sarrifka/iu;
/** "Budget überschritten", "Kikumbusho cha malipo", "新增收款人": the heading of a notice about something other than a payment made. */
export function tellsNoPayment(title: string): boolean {
  const written = title.normalize('NFC').toLowerCase();
  const text = written.replace(NAMED_SO, (name) => ' '.repeat(name.length));
  if (NO_PAYMENT_UNSPACED.test(text) || EXCHANGE_RATE.test(text) || OWED.test(text) || AS_WRITTEN.test(text) || ASKED_TO.test(text)) return true;
  // "Meta" alone sells advertising; "Meta de ahorro" is a goal.
  if (/^\P{L}*meta\P{L}*$/iu.test(text)) return false;
  // "Pré-aprovado", "Pre-approved": one word, in two pieces.
  return `${text} ${text.includes('-') ? text.replace(/(?<=\p{L})-(?=\p{L})/gu, '') : ''}`.split(/[\s:;,.!?¿¡|/()–—-]+/u).some((part) => {
    const word = part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '');
    if (NOT_SO.test(word)) return false;
    if (/[\p{Lo}\p{Script=Georgian}\p{Script=Armenian}]/u.test(word)) {
      // "هدفك", "بالميزانية", "התלונה", "লক্ষ্যের", "የቅሬታ": with what is written onto the word before and behind it. "طلبات" is a delivery app.
      return !/^(?:ال)?طلبات$/u.test(word) && [word, word.replace(/^[وف]?(?:ال|بال|لل)/u, ''), word.replace(/^[وفبلكהובלמשכየለበከ]/u, ''), word.replace(/^[והבלמשכ]{2}/u, '')]
        .some((form) => NO_PAYMENT_WRITTEN.has(form) || startsWithOne(form, NO_PAYMENT_WRITTEN, /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(form) ? 3 : 4, 6));
    }
    // "Budgeten", "kuponunuzun"; "Kreditantrag", "Låneansökan": with an ending, or grown onto the end of another word.
    const plain = fold(word);
    if (NO_PAYMENT.has(plain) || TO_DO.has(plain) || startsWithOne(plain, NO_PAYMENT, 5, 6)) return true;
    for (let at = 3; plain.length - at >= 6; at += 1) if (NO_PAYMENT.has(plain.slice(at))) return true;
    return false;
  });
}
const NO_STEM = words('limit limite limita limiti creat minima offer quote დავა');
/** "Loyer dû": without its accent the word is "of the". */
const OWED = /(?<!\p{L})dûe?s?(?!\p{L})/u;
/**
 * "Complete your payment", "Paga tu recibo de luz", "Betaal je rekening", "Faturanızı ödeyin": an order, and what to do it with. Asked of a
 * heading in small letters; "Conferma di pagamento" and "Paga extra" order nothing.
 */
const ASKED_TO = new RegExp([
  /^\P{L}*(?:(?:please|now)\s+)?(?:set\s?-?up|confirm|verify|approve|authori[sz]e|complete|finish|review|check|track|schedule|make|pay|settle|choose|submit)\s+(?:your|an?|the|this|these)(?!\p{L})/u,
  /^\P{L}*(?:don['’]t\s+forget|remember|time)\s+(?:to|your|the)(?!\p{L})/u,
  /^\P{L}*(?:payez|réglez|règle|paie|confirmez|confirme|validez|valide|vérifiez|vérifie|complétez|finalisez|finalise|configurez|programmez|autorisez|approuvez|planifiez|effectuez|pensez|n['’]oubliez)\s+(?:(?:votre|vos|ton|ta|tes|les?|la|une?|cet|cette|ce|à|pas)(?!\p{L})|l['’])/u,
  /^\P{L}*(?:paga|pag[áu]e?|abon[ae]|confirm[ae]|confirmá|valid[ae]|verifi(?:ca|que)|revis[ae]|revisá|complet[ae]|configur[ae]|program[ae]|autori(?:za|ce)|aprueb[ae]|reali(?:za|ce)|ha(?:z|ga)|evit[ae]|recuerda|no\s+olvides)\s+(?:tus?|sus?|el|las?|los|est[ea]|una?|pagar)(?!\p{L})/u,
  /^\P{L}*(?:paga(?:te)?|paghi|salda(?:te)?|conferma(?:te)?|confermi|verifica(?:te)?|verifichi|controlla(?:te)?|controlli|completa(?:te)?|completi|configura|imposta|programma|autorizza(?:te)?|autorizzi|approva(?:te)?|effettua(?:te)?)\s+(?:(?:il|la|lo|gli|le|i|una?|quest[oa]|tu[oa])(?!\p{L})|(?:l|quest)['’])/u,
  /^\P{L}*(?:beheer|gira|gestione)\s+(?:je|jouw|uw?|de|het|as?|os?|[st]uas?|[st]eus?|[st]us?)(?!\p{L})/u,
  /^\P{L}*(?:ricorda(?:ti|te)?\s+di|não\s+(?:se\s+)?esqueça|jangan\s+lupa|unutma)(?!\p{L})/u,
  /^\P{L}*(?:pag(?:a|ue)|quite|confirm[ae]|verifi(?:ca|que)|valid[ae]|complet[ae]|conclu[ai]|finali[zs][ae]|configur[ae]|agend[ae]|program[ae]|autori[zs][ae]|aprov[ae]|fa(?:ça|z)|evit[ae]|revis[ae])\s+(?:[ao]s?|[st]uas?|[st]eus?|est[ea]|ess[ea]|uma?)(?!\p{L})/u,
  /^\P{L}*(?:(?:bezahlen|zahlen|begleichen|bestätigen|prüfen|überprüfen|kontrollieren|autorisieren|genehmigen|schließen|richten|planen|überweisen|denken)\s+sie|(?:bezahl|zahl|begleich|bestätig|prüf|überprüf|kontrollier|genehmig|schließ|richt|plan|überweis)e?\s+(?:dein(?:e[nr]?)?|die|den|das|diese[ns]?|jetzt)|vergiss|nicht\s+vergessen)(?!\p{L})/u,
  /^\P{L}*(?:betaal|bevestig|controleer|kontroleer|voltooi|verifieer|plan|keur|rond|stel|vergeet)\s+(?:je|jouw|jou|uw?|de|die|het|een|deze|dit|hierdie|nu|niet)(?!\p{L})/u,
  /^\P{L}*(?:betala|bekräfta|godkänn|verifiera|kontrollera|slutför|granska|planera|glöm)\s+(?:din|ditt|dina|en|ett|den|det|denna|detta|nu|inte)(?!\p{L})/u,
  /^\P{L}*(?:betal|bekreft|bekræft|godkjenn|godkend|kontroller|tjek|fullfør|gennemfør|planlegg|planlæg|glem)\s+(?:\p{L}+\s+)?(?:din|ditt|dine|dit|en|et|den|det|denne|dette|nå|nu|ikke)(?!\p{L})/u,
  /^\P{L}*(?:maksa(?!\s+par(?!\p{L}))|vahvista|hyväksy|tarkista|viimeistele|muista|kinnita|kontrolli|lõpeta)\s+\p{L}/u,
  /^\P{L}*(?:apmokėki?t?e?|sumokėki?t?e?|patvirtinki?t?e?|patikrinki?t?e?|užbaikite|apmaksā(?:jiet)?|samaksā(?:jiet)?|apstiprini(?:et)?|pārbaudi(?:et)?|pabeidziet)(?!\p{L})/u,
  /^\P{L}*(?:zapłać|opłać|ureguluj|potwierdź|zatwierdź|sprawdź|dokończ|zaplanuj|zaplať(?:te)?|uhraď(?:te)?|potvrď(?:te)?|schvalte|schváľte|ověřte|overte|zkontrolujte|skontrolujte|dokončete|dokončite|plati(?:te)?|podmirite|potvrdi(?:te)?|odobrite|provjerite|proverite|dovršite|plačaj(?:te)?|potrdi(?:te)?|preverite)(?!\p{L})/u,
  /^\P{L}*(?:платете|плати(?:те|(?=\s+(?!(?:в|във|с|със|на)\s)\p{Ll}))|потвърдете|потвърди|одобрете|проверете|завършете|оплати(?:те)?|внесите|погасите|подтверди(?:те)?|одобрите|проверь(?:те)?|завершите|сплатіть|сплати|оплатіть|погасіть|підтвердіть|підтверди|схваліть|перевірте|завершіть|аплаціце|пацвердзіце|праверце|потврдите|потврдете|проверите)(?!\p{L})/u,
  /^\P{L}*(?:fizess(?:e|d)?|erősíts(?:e|d)|hagy(?:ja|d)|ellenőrizz(?:e|d)|fejezz(?:e|d)|rendezz(?:e|d)|ne\s+felejts(?:e|d)|plăt(?:ește|eşte|iți|iţi)|achită|achitați|confirm(?:ă|ați)|aprob(?:ă|ați)|verific(?:ă|ați)|finaliz(?:ează|ați)|nu\s+uita(?:ți)?)(?!\p{L})/u,
  /^\P{L}*(?:πληρώστε|εξοφλήστε|επιβεβαιώστε|εγκρίνετε|ελέγξτε|ολοκληρώστε|μην\s+ξεχ\p{L}+|paguani|paguaj|konfirmoni|verifikoni|kontrolloni|miratoni|greiddu|greiðið|staðfestu|staðfestið|samþykktu|athugaðu|kláraðu|mundu|վճարեք|հաստատեք|ստուգեք)(?!\p{L})/u,
  /(?<!\p{L})(?:öde(?:yin(?:iz)?)?|onayla(?:yın(?:ız)?)?|doğrula(?:yın(?:ız)?)?|tamamla(?:yın(?:ız)?)?|planla(?:yın)?|kontrol\s+ed(?:in(?:iz)?)|kontrol\s+et|unutmayın|ödəyin|təsdiqləyin|yoxlayın|tamamlayın|to['‘’ʻ]lang|tasdiqlang|tekshiring|төлеңіз|растаңыз|тексеріңіз|төлөңүз|ырастаңыз|текшериңиз|\p{L}+н[аоөэ]\s+[уү][уү])\P{L}*$/u,
  /^\P{L}*(?:שלמו|שלם|אשרו|אשר|בדקו|בדוק|השלימו)\s+(?:את|ה)|^\P{L}*(?:ادفع|أكد|اكد|أكّد|راجع|وافق|أكمل|اكمل|تأكد|تحقق|لا\s+تنس[َى]?)\s|^\P{L}*سدد\s+\p{L}+ك(?!\p{L})|(?:پرداخت|تأیید|تایید|بررسی|تکمیل)\s+کنید\P{L}*$|(?:کریں|کیجیے)\P{L}*$/u,
  /(?:करें|कीजिए|कीजिये|चुकाएं|चुकाएँ|भरें|गर्नुहोस्|करा|করুন|કરો|ਕਰੋ|செய்யவும்|செய்யுங்கள்|செலுத்துங்கள்|செலுத்தவும்|చేయండి|చెల్లించండి|ಮಾಡಿ|ಪಾವತಿಸಿ|ചെയ്യുക|അടയ്ക്കുക|කරන්න|ගෙවන්න|ይክፈሉ|ያረጋግጡ)\P{L}*$/u,
  /^\P{L}*(?:bayar(?:lah)?|sahkan|setujui|luluskan|periksa|semak|selesaikan|lengkapi|jadwalkan)(?!\p{L}).*(?<!\p{L})(?:anda|kamu|mu|awak)(?!\p{L})|^\P{L}*(?:bayaran|kumpirmahin|i-?confirm|suriin|aprubahan|huwag\s+kalimutan)\s+(?:ang|mo|na|ito|mong)(?!\p{L})|^\P{L}*(?:lipa|thibitisha|kamilisha|hakikisha|usisahau)\s+(?:\p{L}+\s+)?(?:yako|zako|lako|hii|hili|kulipa)(?!\p{L})/u,
  /^\P{L}*(?:hãy|vui\s+lòng|xin|đừng\s+quên)(?!\p{L})|^\P{L}*(?:กรุณา|โปรด|อย่าลืม|សូម|ກະລຸນາ|请|請(?!求)|别忘|別忘|记得|記得)|[のを]お願い|お忘れなく|^(?!.*완료).*(?:하세요|해\s?주세요|바랍니다)\P{L}*$/u,
].map((part) => part.source).join('|'), 'u');
/** "Cancel your subscription", "Gérez vos abonnements", "Aboneliklerini yönet": what the reader could do. Whole words only: "Cancelled" and "Yenilendi" tell of something done. */
const TO_DO = words(`
  cancel manage activate kündige kündigen verwalte verwalten erneuere aktiviere aktivieren annulez annuler résiliez gérez gérer renouvelez activez cancela cancele cancelar gestiona gestionar administra
  administre renueva renueve gerencie gerenciar renove ative annulla gestisci rinnova annuleer verleng activeer avbryt hantera förnya aktivera avslutt administrer forny aktiver opsig peruuta hallitse aktivoi
  anuluj zarządzaj odnów aktywuj zrušte spravujte obnovte aktivujte kezelje aktiválja anulează gestionează reînnoiește activează отменете управлявайте подновете активирайте отмените управляйте продлите активируйте
  скасуйте керуйте поновіть активуйте otkažite upravljajte obnovite aktivirajte prekličite podaljšajte откажите управљајте обновите активирајте ακυρώστε διαχειριστείτε ανανεώστε ενεργοποιήστε yönet yönetin yenile yenileyin
  etkinleştir etkinleştirin yenilə aktivləşdir batalkan kelola perpanjang perbaharui aktifkan kanselahin pamahalaan ghairi dhibiti`);
const startsWithOne = (word: string, list: ReadonlySet<string>, least: number, more: number): boolean => {
  for (let length = Math.max(least, word.length - more); length < word.length; length += 1) { const start = word.slice(0, length); if (list.has(start) && !NO_STEM.has(start)) return true; }
  return false;
};

/** A movement, and not merely news of one. */
const MOVEMENTS = words(`
  transaction transactions txn activity movement movements kontobewegung kontoumsatz kartenumsatz kreditkartenumsatz umsatz umsätze transaktion transaktionen buchung mouvement mouvements opération opérations
  movimiento movimientos operación operaciones transacción transacciones movimento movimentos movimentação operação operações transação transacção transações movimenti operazione operazioni transazione transazioni moviment moviments operació
  transactie transacties mutatie mutaties transakcja transakcje operacja operacje pohyb pohyby transakce transakcia transakcie számlamozgás tranzakció tranzakciók művelet tranzacție tranzacții tranzacția operațiune mișcare
  transaktioner transaksjon transaksjoner kontohändelse händelse kontobevægelse bevægelse kontobevegelse bevegelse tapahtuma tilitapahtuma korttitapahtuma færsla hreyfing συναλλαγή συναλλαγές κίνηση κινήσεις hareketi hareket işlem işlemi işleminiz
  операция операции транзакция транзакции движение операція операції транзакція транзакції рух transakcija transakcije promet трансакција промет operacija darījums tehing transaksion transaksi mutasi transaksyon muamala
  معاملة معاملات عملية حركة تراکنش תנועה פעולה लेनदेन लेन-देन লেনদেন ธุรกรรม รายการ`);
/** The same word where no heading was seen with it yet. */
const MORE_MOVEMENTS = words(`
  kontotransaktion kontotransaksjon korttransaktion korttransaksjon kontobuchung kartentransaktion kartenbuchung kreditkartentransaktion kaarttransactie pastransactie kaartmutatie postering kortafærsla kaarditehing kontotehing sandoris operācija
  operace operácia kártyatranzakció kártyaművelet tranzacția tranzacţie operațiunea operaţiune transaksioni veprim lëvizje hareketi əməliyyat əməliyyatı hərəkəti transacció transacção transacções movemento transacción
  аперацыя транзакцыя рух промена промене промјена промјене promena promene promjena promjene prometa прометот промената промяна операција operatsiya operatsiyasi tranzaksiya amaliyot амалиёт транзаксия гүйлгээ ტრანზაქცია ოპერაცია գործարք գործառնություն עסקה عمليه معامله حركه ٹرانزیکشن ट्रांजैक्शन ट्रांज़ैक्शन ट्रांसेक्शन कारोबार व्यवहार
  ট্রানজেকশন ট্রানজ্যাকশন ট্রান্সজেকশন વ્યવહાર లావాదేవీ ഇടപാട് ವಹಿವಾಟು பரிவர்த்தனை ගනුදෙනුව ගනුදෙනුවක් ግብይት transaksie kaarttransaksie tranzaksyon transakshon movementu`);
const MOVEMENT_UNSPACED = /交易|动账|動帳|取引|거래|รายการ|ธุรกรรม|ລາຍການ|ທຸລະກ|ប្រតិបត្តិការ|giao\s+d[ịi]ch/iu;
/** "Transaction", "movimiento", "işlem", "операція": something moved, and the word does not say which way. */
export const namesAMovement = (text: string): boolean => MOVEMENT_UNSPACED.test(text) || partsOf(text).some((word) => MOVEMENTS.has(word) || MORE_MOVEMENTS.has(word));
const CARDS = words(`
  card cards karte karten kreditkarte debitkarte girocard carte carta tarjeta cartão cartões targeta pas betaalpas kaart karta karty karcie kartą kartě kartou kártya bankkártya cardul kort kortet kortti kortilla korttitapahtuma kartenumsatz kreditkartenumsatz
  κάρτα κάρτας kart kartı kartınız kartınızda карта карте карты картой картка картці карткою картцы карткай картамен картаңыз kartica kartici karticom kartu kad بطاقة بطاقتك البطاقة کارت כרטיס בכרטיס בכרטיסך บัตร`);
const CARD_MOVEMENT = /^(?=.*(?:卡|カード|카드))(?=.*(?:交易|取引|거래|动账|動帳))|^(?=.*th[ẻe](?!\p{L}))(?=.*giao\s+d[ịi]ch)/iu;
/** What is written straight before or behind a figure: "zł", "kr", "Rp", "so'm". */
const FIGURE = /(?:(?<![\p{L}\p{M}])\p{L}{1,4}\.?\s?|\p{Sc}\s?)?[-−+]?\s?\p{Nd}[\p{Nd}.,:/'’\u00a0\u202f -]*(?:\p{Sc}|\p{L}[\p{L}\p{M}'’]{0,5}(?![\p{L}\p{M}'’]))?/gu;
/**
 * "Card transaction" over "£12.40, NORTHSHOP": the text is a sum and a name, and only its heading tells that a card paid. In front of
 * a sentence the heading says nothing that the sentence does not.
 */
export function opensBareLine(title: string, text: string): boolean {
  const parts = partsOf(title.normalize('NFC').replace(CARD_KINDS, ' '));
  if (!CARD_MOVEMENT.test(title.normalize('NFC')) && !(parts.some((part) => MOVEMENTS.has(part)) && parts.some((part) => CARDS.has(part)))) return false;
  if (readNoticeTitle(title) !== '' || text.length > 90 || !/\p{Nd}/u.test(text)) return false;
  const names = text.replace(FIGURE, ' ').match(/[\p{L}\p{M}'’&.-]*\p{L}[\p{L}\p{M}'’&.-]*/gu) ?? [];
  return names.length > 0 && names.length <= 6 && names.every((name) => !/^\P{L}*\p{Ll}/u.test(name));
}

const A_CARD = /(?<!\p{L})(?:card(?:s|ul|urile)?|visa|master\s?card|amex|\p{L}*kart(?:[eaıiëąęyuoů]|ou|en|[ıi]n[ıi]z\p{L}*|la)?|cartes?|carta|tarjetas?|targeta|cart[ãa]o|cart[õo]es|kort(?:et|en|a|i\p{L}*|ti\p{L}*)?|kaar[td]i?\p{L}*|kártya\p{L}*|kart[iíy][cč]\p{L}*|кар[тк]\p{L}*|κάρτ\p{L}*|kadi?|thẻ)(?!\p{L})|カード|卡|بطاق|کارت|کارڈ|כרטיס|कार्ड|কার্ড|บัตร|카드|քարտ|ბარათ/iu;
/** The bank a title names among other words: the iPhone does not say which app wrote. */
const holderIn = (title: string, holdsMoney: (name: string) => boolean): string => {
  const parts = title.trim().split(/\s+/);
  // "HDFC Bank Card" over "BLUE DOOR BOOKS / ₹640.00": the card in the phone's wallet, and part of what is told.
  if (parts.length < 2 || parts.length > 8 || A_CARD.test(title)) return '';
  for (let take = Math.min(4, parts.length - 1); take > 0; take -= 1) for (let at = 0; at + take <= parts.length; at += 1) {
    const name = parts.slice(at, at + take).join(' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '');
    if (name.length > 1 && holdsMoney(name)) return name;
  }
  return '';
};

/**
 * The same for a notice that arrives as one text with its heading on the first line: what to read of it, and the line
 * above when that is neither a heading nor an app that holds money ("Tesco", "Sam", "Daily Mail").
 */
export function noticeParts(notice: string, holdsMoney: (name: string) => boolean = () => false): { text: string; above: string | null } {
  const [, title, text] = /^\s*([^\n]+?)[ \t]*\n\s*(\S[\s\S]*)$/u.exec(notice) ?? [];
  if (!title) return { text: notice, above: null };
  // "DKB" over "24,99 € bei REWE": the bank, and no shop. What follows may have a heading of its own. "楽天カード" over
  // "490円 …" is all that tells of a card, and is read.
  const bare = opensBareLine(title, text);
  if (!bare && holdsMoney(title)) return { text: /カード|信用卡|카드/u.test(title) ? notice : noticeParts(text).text, above: null };
  // "HSBC Alert", "Thông báo BIDV": the bank and a word for its news.
  if (bare) return { text: `${title} ${text}`, above: null };
  const heading = readNoticeTitle(title, holderIn(title, holdsMoney));
  return heading === title ? { text: notice, above: title } : { text: heading ? `${heading}: ${text}` : text, above: null };
}
export const withoutNoticeHeading = (notice: string): string => noticeParts(notice).text;
