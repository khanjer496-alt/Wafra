'use strict';
// Texts that write the amount with a symbol ("$45.20", "£12.50", "12,50 €"),
// and what the instant banner must say for each. One table for every engine:
//   instant-alert.test.js            the patterns in JavaScript
//   kotlin-regex.test.js             the patterns in Java
//   export-instant-alert-fixture.cjs the iPhone's reader, in Swift
//   repair/instant-alert-symbols.test.cjs  the main parser, which must agree
//
// The last column says where a text comes from: a sample's id in
// scripts/parser-global-eval/samples, scripts/universal-launch-eval or
// scripts/test/fixtures, or the test file it already stands in.

/** Money out: [text, amount as written, shop, card or account digits, source]. */
const SPENT = [
  ['You spent ₦3,500.00 at CHICKEN REPUBLIC ADMIRALTY with your Kuda card ending 2290.', '₦3,500.00', 'CHICKEN REPUBLIC ADMIRALTY', '2290', 'AF-NG-KUDA-1'],
  ['Du hast 12,40 € bei REWE Markt GmbH bezahlt. 🛒', '12,40 €', 'REWE Markt GmbH', null, 'EU-DE-N26-1'],
  ['Crédit Agricole : Retrait DAB de 60,00 € le 18/09/2026 à 11h32 sur le compte ***1234. Solde disponible : 512,08 €', '60,00 €', null, null, 'EU-FR-CA-1'],
  ['Chase Freedom Unlimited: You made a $6.45 transaction with STARBUCKS STORE 08262 on Sep 3, 2026 at 7:42 AM ET.', '$6.45', 'STARBUCKS STORE 08262', null, 'NA-US-CHASE-CC-1'],
  ['Chase Sapphire Preferred: You made an online, phone, or mail transaction of $15.49 with NETFLIX.COM on Sep 5, 2026 at 11:02 PM ET.', '$15.49', 'NETFLIX.COM', null, 'NA-US-CHASE-CNP-1'],
  ['Chase: You made an ATM withdrawal of $200.00 on Sep 13, 2026 at 2:15 PM ET from your account ending in 4821.', '$200.00', null, '4821', 'NA-US-CHASE-ATM-1'],
  ['Chase: Your $142.80 payment to PG&E was sent on Sep 18, 2026 from your account ending in 4821. Confirmation #: 9KD4-71XZ.', '$142.80', 'PG&E', '4821', 'NA-US-CHASE-BILLPAY-1'],
  ['BofA: Debit card purchase of $54.32 at WHOLE FOODS MARKET #10293 on 09/08/2026 for account ending in 4455. Not you? Call 800.432.1000.', '$54.32', 'WHOLE FOODS MARKET', '4455', 'NA-US-BOFA-DEBIT-1'],
  ["Wells Fargo: Card ending in 1234 was used for a purchase of $27.45 at TRADER JOE'S #551 on 09/09/26. Reply STOP to cancel alerts.", '$27.45', "TRADER JOE'S", '1234', 'NA-US-WF-CARD-1'],
  ["Citi Alert: A $132.87 transaction was made at COSTCO WHSE #0148 on your Citi Double Cash card ending in 5678 on 09/10/2026. Didn't make this purchase? Call 1-800-950-5114.", '$132.87', 'COSTCO WHSE', '5678', 'NA-US-CITI-CC-1'],
  ['Capital One: A purchase of $42.18 was charged to your Quicksilver card ending in 1234 at UBER EATS on Sep 11, 2026. Questions? Call 1-800-227-4825.', '$42.18', 'UBER EATS', '1234', 'NA-US-CAPONE-CC-1'],
  ['American Express: A charge of $1,245.00 at DELTA AIR LINES was approved on your Card ending in 31005 on Sep 20, 2026. Not you? Call 1-800-528-4800.', '$1,245.00', 'DELTA AIR LINES', null, 'NA-US-AMEX-CC-1'],
  ['Discover: A transaction of $64.50 at TARGET 00012345 was made on your card ending in 4567 on 09/17/2026. Text STOP to end alerts.', '$64.50', 'TARGET 00012345', '4567', 'NA-US-DISCOVER-CC-1'],
  ['U.S. Bank: Debit card purchase of $18.75 at CHIPOTLE 2345 on 09/21/26 from acct ending 4321. Not you? Call 800-872-2657.', '$18.75', 'CHIPOTLE 2345', '4321', 'NA-US-USBANK-DEBIT-1'],
  ['PNC Alert: Your bill payment of $89.50 to COMCAST was paid from account ending in 7788 on 09/24/2026.', '$89.50', 'COMCAST', '7788', 'NA-US-PNC-BILLPAY-1'],
  ['TD Bank: Your Visa Debit Card ending in 4455 was used for $72.40 at PUBLIX SUPER MARKETS on 09/25/2026.', '$72.40', 'PUBLIX SUPER MARKETS', '4455', 'NA-US-TDUS-CARD-1'],
  ["You spent $12.50 at McDonald's with your Cash Card", '$12.50', "McDonald's", null, 'NA-US-CASHAPP-CARD-1'],
  ['RBC Royal Bank: A purchase of $54.21 was made at SOBEYS #4521 on your RBC Visa card ending in 1234 on Sep 12, 2026.', '$54.21', 'SOBEYS', '1234', 'NA-CA-RBC-CC-1'],
  ['TD Alert: A purchase of $38.90 was made at TIM HORTONS #1234 using your TD Aeroplan Visa ending in 5678 on Sep 12.', '$38.90', 'TIM HORTONS', '5678', 'NA-CA-TD-CC-1'],
  ['TD Alert: A withdrawal of $100.00 was made from your TD chequing account ending in 2468 at an ATM on Sep 19.', '$100.00', null, '2468', 'NA-CA-TD-ATM-1'],
  ['Scotiabank InfoAlert: A purchase of $72.15 was made on your Scotia Momentum VISA card ending in 4321 at LOBLAWS 1023 on 2026-09-24.', '$72.15', 'LOBLAWS 1023', '4321', 'NA-CA-SCOTIA-CC-1'],
  ['BMO: Your bill payment of $85.60 to HYDRO ONE was completed from your chequing account ending in 1122 on Oct 1, 2026.', '$85.60', 'HYDRO ONE', '1122', 'NA-CA-BMO-BILL-1'],
  ['Desjardins : Achat de 42,35 $ chez METRO PLUS LAVAL avec votre carte Visa se terminant par 1234 le 2026-09-27 à 18 h 12.', '42,35 $', 'METRO PLUS LAVAL', null, 'NA-CA-DESJ-ACHAT-1'],
  ['CIBC: A debit purchase of $15.60 at SHOPPERS DRUG MART #812 was made with your CIBC Debit Card ending in 4567 on Sep 26, 2026.', '$15.60', 'SHOPPERS DRUG MART', '4567', 'NA-CA-CIBC-DEBIT-1'],
  ["Barclays: You've made a debit card payment of £23.45 at TESCO STORES 2934 from your account ending 4821 on 14/09/26. Not you? Call us on 0800 000 0347.", '£23.45', 'TESCO STORES 2934', '4821', 'UKANZ-GB-BARC-CARD-1'],
  ['Lloyds: A Direct Debit of £62.50 to OCTOPUS ENERGY has been paid from your Classic account ending 5678 on 01/10/26.', '£62.50', 'OCTOPUS ENERGY', '5678', 'UKANZ-GB-LLOY-DD-1'],
  ["You've paid £3.40 to PRET A MANGER using contactless on your debit card ending 2468.", '£3.40', 'PRET A MANGER', '2468', 'UKANZ-GB-NWST-CONT-1'],
  ["Santander: Debit card payment of £56.20 at SAINSBURYS S/MKTS on 18/09/2026 from your account ending 9012. Don't recognise it? Call 0800 000 9065.", '£56.20', 'SAINSBURYS S/MKTS', '9012', 'UKANZ-GB-SANT-CARD-1'],
  ['Nationwide: A Direct Debit of £38.99 to SKY UK LIMITED has been paid from your FlexDirect account ending 7731 on 02/10/2026.', '£38.99', 'SKY UK LIMITED', '7731', 'UKANZ-GB-NWIDE-DD-1'],
  ['Your £41.20 Direct Debit to Thames Water was paid 💧', '£41.20', 'Thames Water', null, 'UKANZ-GB-MONZO-DD-1'],
  ['You spent £12.40 at COSTA COFFEE. Your balance is now £1,045.18.', '£12.40', 'COSTA COFFEE', null, 'UKANZ-GB-STAR-CARD-1'],
  ['💳 Paid £8.95 at Uber', '£8.95', 'Uber', null, 'UKANZ-GB-REVO-CARD-1'],
  ["American Express: A purchase of £145.00 was made at JOHN LEWIS on your Card ending 31005 on 19 Sep 2026. If you don't recognise this, call the number on the back of your Card.", '£145.00', 'JOHN LEWIS', null, 'UKANZ-GB-AMEX-CARD-1'],
  ['Bank of Ireland: A Direct Debit of €89.00 to ELECTRIC IRELAND has been paid from your Current Account ending 1188 on 01/10/2026.', '€89.00', 'ELECTRIC IRELAND', '1188', 'UKANZ-IE-BOI-DD-1'],
  ['PTSB: ATM withdrawal of €200.00 from your account ending 3390 on 27/09/2026 at 10:41. Available balance: €1,312.55.', '€200.00', null, '3390', 'UKANZ-IE-PTSB-ATM-1'],
  ['PTSB: Contactless payment of €4.80 at INSOMNIA COFFEE CO made with your debit card ending 3390 on 03/10/2026.', '€4.80', 'INSOMNIA COFFEE CO', '3390', 'UKANZ-IE-PTSB-CONT-1'],
  ["You've spent $45.00 at Woolworths Bondi Junction with your card ending 7890.", '$45.00', 'Woolworths Bondi Junction', '7890', 'UKANZ-AU-CBA-CARD-1'],
  ['ANZ: Your Visa Debit card ending 2211 was used for $67.30 at COLES 0745 MELBOURNE on 21/09/2026.', '$67.30', 'COLES 0745 MELBOURNE', '2211', 'UKANZ-AU-ANZ-CARD-1'],
  ['ANZ: $200.00 was withdrawn at an ATM using your card ending 2211 on 28/09/2026 at 6:12pm.', '$200.00', null, '2211', 'UKANZ-AU-ANZ-ATM-1'],
  ['You spent $23.50 at BP CONNECT PARRAMATTA', '$23.50', 'BP CONNECT PARRAMATTA', null, 'UKANZ-AU-WBC-CARD-1'],
  ['Westpac: Your BPAY payment of $186.40 to AGL ENERGY (Biller code 12345) was successful on 04/10/2026. Receipt number 7382910.', '$186.40', 'AGL ENERGY', null, 'UKANZ-AU-WBC-BPAY-1'],
  ['ASB: Your Visa Debit card ending 6543 was used for $34.50 at WOOLWORTHS PONSONBY on 17/09/2026.', '$34.50', 'WOOLWORTHS PONSONBY', '6543', 'UKANZ-NZ-ASB-CARD-1'],
  ["You've spent $18.90 at Z ENERGY TAKAPUNA with your Flexi Debit Visa ending 4321.", '$18.90', 'Z ENERGY TAKAPUNA', '4321', 'UKANZ-NZ-BNZ-CARD-1'],
  ['Your card ending 4412 was charged ₺86,50 at MIGROS ATASEHIR on 2026-10-10.', '₺86,50', 'MIGROS ATASEHIR', '4412', 'U-CURRENCY-1'],
  ['Your card ending 9012 was charged GH₵ 120.50 at MELCOM ACCRA on 2026-10-06.', 'GH₵ 120.50', 'MELCOM ACCRA', '9012', 'U-CURRENCY-6'],
  ['Your card ending 1199 was charged ₱ 640.00 at SM SUPERMARKET on 2026-10-03.', '₱ 640.00', 'SM SUPERMARKET', '1199', 'U-CURRENCY-10'],
  ['TD: A purchase of $73.25 was made at CANADIAN TIRE 118 with your TD Cash Back Visa ending in 4410 on Oct 3, 2026.', '$73.25', 'CANADIAN TIRE 118', '4410', 'U-POLICY-1'],
  ["Barclays: Debit card purchase of £23.40 at GREGGS 0412 on 04/10/2026 from your account ending 7781. Don't recognise it? Call 0800 000 1234.", '£23.40', 'GREGGS 0412', '7781', 'U-POLICY-11'],
  ['NAB: $60.00 was withdrawn at an ATM using your card ending 9876 on 03/10/2026 at 4:40pm.', '$60.00', null, '9876', 'U-ROLES-FIELDS-6'],
  ["Nationwide: You've made a debit card payment of £31.50 at BOOTS 0212 from your account ending 7781 on 05/10/2026.", '£31.50', 'BOOTS 0212', '7781', 'U-SEMANTICS-1'],
  ['Wells Fargo: An ATM withdrawal of $80.00 was made from your account ending in 4471 on Oct 4, 2026.', '$80.00', null, '4471', 'U-SEMANTICS-4'],
  ['Fifth Harbor Bank: A $76.40 transaction was made at TARGET T-1123 on your card ending in 1209 on 10/03/2026.', '$76.40', 'TARGET T-1123', '1209', 'U-SEMANTICS-5'],
  ['Wells Fargo: Your $210.45 payment to CITY WATER was sent on Oct 2, 2026 from your account ending in 0812.', '$210.45', 'CITY WATER', '0812', 'U-SEMANTICS-10'],
  ['Card payment of £62.18 to TESCO STORES 2214 using card ending 4821.', '£62.18', 'TESCO STORES 2214', '4821', 'GB-HSBC-POS-4'],
  ['A charge of £38.50 at DELIVEROO was approved on your Card ending 14821.', '£38.50', 'DELIVEROO', null, 'GB-AMEX-CC-9'],
  ['£50.00 cash withdrawal\nATM LINK SAINSBURYS', '£50.00', null, null, 'GB-ATM-10'],
  ['Chase Freedom: You made a $27.43 transaction with STARBUCKS STORE 0321 on Oct 10, 2026 at 8:14 AM ET.', '$27.43', 'STARBUCKS STORE 0321', null, 'US-CHASE-POS-1'],
  ['Chase: A $54.12 debit card transaction to WHOLE FOODS MARKET on 10/09/2026 exceeded your $0.00 set alert. Card ending 4821.', '$54.12', 'WHOLE FOODS MARKET', '4821', 'US-CHASE-THRESH-2'],
  ['BofA: Debit card purchase of $61.07 at TARGET 00012345 on 10/10. Card ending 4821. Reply STOP to end texts.', '$61.07', 'TARGET 00012345', '4821', 'US-BOFA-POS-3'],
  ['A charge of $15.49 at NETFLIX.COM was made on your Quicksilver card ending in 4821.', '$15.49', 'NETFLIX.COM', '4821', 'US-CAPONE-5'],
  ['RBC Royal Bank: A purchase of $42.18 was made at LOBLAWS #1023 on your RBC Visa ending in 4821.', '$42.18', 'LOBLAWS', '4821', 'CA-RBC-POS-1'],
  ['TD Alert: A withdrawal of $200.00 was made from your account ending 4821 at a TD ATM on Oct 9.', '$200.00', null, '4821', 'CA-TD-WD-3'],
  ['Desjardins : Achat de 23,75 $ chez METRO PLUS effectué avec votre carte se terminant par 4821.', '23,75 $', 'METRO PLUS', null, 'CA-SCOTIA-FR-4'],
  ['You spent $34.60 at WOOLWORTHS 3321 SYDNEY with your card ending 4821.', '$34.60', 'WOOLWORTHS 3321 SYDNEY', '4821', 'AU-CBA-POS-1'],
  ['Du hast 12,49 € bei REWE bezahlt.', '12,49 €', 'REWE', null, 'DE-N26-POS-1'],
  ['Compra con tarjeta *4821 de 34,15 € en MERCADONA aceptada.', '34,15 €', 'MERCADONA', null, 'ES-BBVA-POS-1'],
  ['Se ha cargado un recibo de 45,60 € de IBERDROLA en tu Cuenta NARANJA.', '45,60 €', 'IBERDROLA', null, 'ES-RECIBO-4'],
  ['Hai pagato 3,20 € a Bar Centrale', '3,20 €', 'Bar Centrale', null, 'IT-SATISPAY-3'],
  ['Betaling van € 18,45 aan Albert Heijn 1234 is gelukt.', '€ 18,45', 'Albert Heijn 1234', null, 'NL-ING-POS-1'],
  ['Je hebt € 9,99 betaald aan Spotify', '€ 9,99', 'Spotify', null, 'NL-BUNQ-3'],
  ['You made a $245.75 transaction with your card ending 3381 at TARGET. Your daily spending limit has been updated.', '$245.75', 'TARGET', '3381', 'RT2-US-PURCHASE-6'],
  ['A purchase of $45.00 was made at TARGET on card ending 1234. Credit limit increased to $5,000.', '$45.00', 'TARGET', '1234', 'RT2-US-PURCHASE-7'],
  ['Capital One: A charge of $23.18 at TARGET T-1234 was made on your card ending in 5521.', '$23.18', 'TARGET T-1234', '5521', 'WW-US-PURCHASE-1'],
  ['TD: A purchase of $54.10 was made at METRO #123 on your TD Debit Card ending 7731.', '$54.10', 'METRO', '7731', 'WW-CA-PURCHASE-5'],
  ['You spent $12.80 at COLES 0456 with your card ending 3301.', '$12.80', 'COLES 0456', '3301', 'WW-AU-PURCHASE-7'],
  ['You paid £23.45 at TESCO', '£23.45', 'TESCO', null, 'kotlin-regex.test.js'],
  ['Spent €12,00 at LIDL', '€12,00', 'LIDL', null, 'kotlin-regex.test.js'],
  ['Chase: You withdrew $200.00 at ATM 5TH AVE NY from account ending 4321 on Oct 2, 2026.', '$200.00', 'ATM 5TH AVE NY', '4321', 'best-effort-autopost.test.js'],
  ['Chase: You made a $24.86 purchase at NORTH STAR MARKET with card ending 4421.', '$24.86', 'NORTH STAR MARKET', '4421', 'best-effort-autopost.test.js'],
  ['You made a purchase on card ending in 2210 for $86.00 at HARBOUR HARDWARE. If you received this message in error, contact us.', '$86.00', 'HARBOUR HARDWARE', '2210', 'best-effort-autopost.test.js'],
  ['Lakeside Bank: $64.90 spent at RIVERSIDE GROCER on card ending 2201. Not you? Call 1-800-555-0100.', '$64.90', 'RIVERSIDE GROCER', '2201', 'best-effort-autopost.test.js'],
  ['A $54.12 purchase was made at AMAZON on card ending 4821. Your available credit limit is $2,945.88.', '$54.12', 'AMAZON', '4821', 'alert-market-packs.test.js'],
  ['Chase acct 1234: A charge of $64.10 at SAMPLE GRILL on Oct 2, 2026 at 7:00 PM ET is greater than your $5.00 limit in your Alerts settings.', '$64.10', 'SAMPLE GRILL', '1234', 'best-effort-autopost.test.js'],
  ['Capital One: Your purchase for $23.50 at SAMPLE DINER was approved.', '$23.50', 'SAMPLE DINER', null, 'best-effort-autopost.test.js'],
  ['Chase Sapphire: A $15.49 transaction with NETFLIX.COM was made on Oct 1, 2026.', '$15.49', 'NETFLIX.COM', null, 'best-effort-autopost.test.js'],
  ['You paid NT$350.00 at TAIPEI NOODLE HOUSE with card ending 4410 on 05/10/2026.', 'NT$350.00', 'TAIPEI NOODLE HOUSE', '4410', 'best-effort-autopost.test.js'],
  ['You paid NZ$15.00 at KIWI CAFE with card ending 4410 on 05/10/2026.', 'NZ$15.00', 'KIWI CAFE', '4410', 'best-effort-autopost.test.js'],
  ['You paid US$15.00 at CORNER CAFE with card ending 4410 on 05/10/2026.', 'US$15.00', 'CORNER CAFE', '4410', 'best-effort-autopost.test.js'],
  ['You paid S$15.00 at CORNER CAFE with card ending 4410 on 05/10/2026.', 'S$15.00', 'CORNER CAFE', '4410', 'best-effort-autopost.test.js'],
  ['Chase: Your card ending 1111 was charged $3.00 at TARGET 0001 on 01/02/2026. Available balance $5.00.', '$3.00', 'TARGET 0001', '1111', 'learned-alert-formats.test.cjs'],
  ['Achat de 23,75 $ chez METRO PLUS effectué avec votre carte se terminant par 4821.', '23,75 $', 'METRO PLUS', null, 'alert-market-packs.test.js'],
  ['Compra con tarjeta *4821 de 34,15 € en MERCADONA aceptada. Código de operación 12345678.', '34,15 €', 'MERCADONA', null, 'alert-market-packs.test.js'],
  ['Chase: You made a $45.00 transaction with your Apple Pay token at TARGET.', '$45.00', 'TARGET', null, 'latam-alert-packs.test.js'],
];

/** Money in, in the same shape. */
const RECEIVED = [
  ['Payday came early! 💸 Your direct deposit of $1,643.22 from INITECH LLC has been deposited into your Checking Account.', '$1,643.22', 'INITECH LLC', null, 'NA-US-CHIME-DD-1'],
  ['RBC Royal Bank: An INTERAC e-Transfer of $150.00 from JOHN SMITH was automatically deposited to your account ending in 8899 on Sep 16, 2026.', '$150.00', 'JOHN SMITH', '8899', 'NA-CA-RBC-ETR-1'],
  ['Barclaycard: A refund of £39.99 from ARGOS LTD has been credited to your card ending 7788 on 23/09/26.', '£39.99', 'ARGOS LTD', '7788', 'UKANZ-GB-BCARD-REFUND-1'],
  ['AIB: A lodgement of €2,640.00 was credited to your account ending 7720 on 25/09/26. Narrative: CONTOSO IRL SAL', '€2,640.00', null, '7720', 'UKANZ-IE-AIB-SAL-1'],
  ['Money in: $1,250.00 from ACME PTY LTD has been deposited into your Smart Access account. Description: PAYROLL', '$1,250.00', 'ACME PTY LTD', null, 'UKANZ-AU-CBA-SAL-1'],
  ['ASB: $1,920.00 has been deposited into your account ending 0001 from KIWI LOGISTICS LTD. Particulars: WAGES', '$1,920.00', 'KIWI LOGISTICS LTD', '0001', 'UKANZ-NZ-ASB-SAL-1'],
  ['BNZ: A refund of $59.99 from THE WAREHOUSE has been credited to your Flexi Debit Visa ending 4321 on 06/10/2026.', '$59.99', null, '4321', 'UKANZ-NZ-BNZ-REFUND-1'],
  ['ASB: A refund of $34.50 from MITRE 10 has been credited to your Visa Debit Mastercard ending 5521 on 05/10/2026.', '$34.50', 'MITRE 10', '5521', 'U-POLICY-19'],
  ['Your refund of $31.00 from CITY BOOKS was credited to card ending 4421.', '$31.00', 'CITY BOOKS', '4421', 'best-effort-autopost.test.js'],
  ['Chase: Your refund of $45.99 from AMAZON has been credited to your account ending 1234', '$45.99', 'AMAZON', '1234', 'rc1-launch-safety.test.cjs'],
  ['HSBC UK: £2,450.00 has been credited to your account ending 5678. Ref: SALARY OCT.', '£2,450.00', null, '5678', 'best-effort-autopost.test.js'],
];

/** What {} may hold in FRAME, and the amount the banner repeats. Null: no banner. */
const FRAME = 'You spent {} at COSTA COFFEE with your card ending 3301.';
const AMOUNTS = [
  // The sign in front.
  ['$45.20', '$45.20'], ['$45', '$45'], ['$0.99', '$0.99'], ['$ 45.20', '$ 45.20'], ['£12.50', '£12.50'], ['€12.50', '€12.50'],
  ['$1,000.00', '$1,000.00'], ['€1,234.56', '€1,234.56'], ['€1.234,56', '€1.234,56'], ['€12,50', '€12,50'], ['$12,345,678.90', '$12,345,678.90'],
  ['US$45.20', 'US$45.20'], ['CA$45.20', 'CA$45.20'], ['C$45.20', 'C$45.20'], ['AU$45.20', 'AU$45.20'], ['A$45.20', 'A$45.20'],
  ['NZ$45.20', 'NZ$45.20'], ['HK$45.20', 'HK$45.20'], ['NT$350.00', 'NT$350.00'], ['S$45.20', 'S$45.20'], ['MX$45.20', 'MX$45.20'], ['R$45,20', 'R$45,20'],
  ['₦3,500.00', '₦3,500.00'], ['₱ 640.00', '₱ 640.00'], ['₺86,50', '₺86,50'], ['GH₵ 120.50', 'GH₵ 120.50'],
  // The sign behind: exactly two decimals, and no digit straight after it.
  ['12,50 €', '12,50 €'], ['12,50€', '12,50€'], ['12.50 €', '12.50 €'], ['1.234,56 €', '1.234,56 €'], ['1 234,56 €', '1 234,56 €'], ['1,234.56 €', '1,234.56 €'], ['45,20 $', '45,20 $'],
  // Hard spaces and direction marks are not part of the amount.
  ['12,50\u00a0€', '12,50 €'], ['1\u202f234,56\u202f€', '1 234,56 €'], ['$\u00a045.20', '$ 45.20'],
  ['\u200e$45.20\u200e', '$45.20'], ['\u202a$45.20\u202c', '$45.20'], ['\u2066$45.20\u2069', '$45.20'], ['$\u200e45.20', '$45.20'], ['\u061c12,50\u200f €', '12,50 €'],
  // A figure that could be read two ways is not read at all, and never cut short.
  ['$23.450', null], ['$1,000.0', null], ['$1,0000', null], ['$1,000.000', null], ['$12.5', null], ['€12,5', null], ['$1,00,000.00', null], ['$45.20.10', null], ["$1'000.00", null],
  ['12,5 €', null], ['12 €', null], ['12,500 €', null], ['1,2,50 €', null], ['12,50 €3', null], ['12,50 € 3301', null], ['3301 12,50 €', null], ['05/10 45.20 $', null],
  // Nothing was spent, or the figure is hidden.
  ['$0', null], ['$0.00', null], ['0,00 €', null], ['$****5.20', null], ['$XX.20', null], ['$·45.20', null], ['***5,20 €', null], ['$45.20XX', null],
  // Signs the banner leaves to the parser: no sample yet shows the wording it accepts.
  ['₹1,250.00', null], ['¥1,500', null], ['₩30,000', null], ['₫450.000', null], ['฿1,250.00', null], ['₵120.50', null], ['RD$45.20', null], ['XYZ$45.20', null],
];

/** Whole texts where the wrong number is easy to pick: [text, amount or null]. */
const TRAPS = [
  // A balance, a limit or a fee first: nothing is announced, as for AED.
  ['Avail bal $1,200.00. You spent $45.20 at COSTA COFFEE.', null],
  ['Available balance: £1,312.55. Card payment £20.00 at BOOTS.', null],
  ['Available credit $2,000.00. Your card ending 3301 was charged $45.20 at COSTA COFFEE.', null],
  ['Your limit is $500.00. You spent $45.20 at COSTA COFFEE.', null],
  ['Fee $2.00. You spent $45.20 at COSTA COFFEE.', null],
  ['Bal USD 1,200.00. You spent $45.20 at COSTA COFFEE.', null],
  ['Avail bal $1,200.00', null],
  ['Your available credit limit is £2,945.88.', null],
  // A balance, a limit or a fee after it is not the amount.
  ['You spent $45.20 at COSTA COFFEE. Avail bal $1,200.00.', '$45.20'],
  ['You spent £45.20 at COSTA COFFEE. Balance £1,200.00. Limit £2,000.00.', '£45.20'],
  ['You spent $45.20 at COSTA COFFEE. Foreign fee $1.20.', '$45.20'],
  ['You made a $45.20 purchase at COSTA COFFEE. Available credit USD 1,000.00', '$45.20'],
  // Card digits, dates, times, phone and reference numbers.
  ['Card ending 001 SR 10.00 at COSTA COFFEE.', null],
  ['Card ending 001 $10.00 at COSTA COFFEE.', null],
  ['Your card ending 3301 was charged $10.00 at COSTA COFFEE.', '$10.00'],
  ['You spent $45.20 at COSTA COFFEE on 05/10/2026 08:14. Ref 88213004. Call 0800 000 1111.', '$45.20'],
  ['Du hast 12,50 € bei REWE bezahlt. 05.10.2026', null],
  // Another currency: the amount with a code keeps the banner it has today.
  ['You spent $45.20 at AMAZON (AED 166.00) with your card ending 3301.', 'AED 166.00'],
  ['AED 166.00 was spent at AMAZON ($45.20) with your card ending 3301.', 'AED 166.00'],
  // Two payments, two directions, or no bank wording around the figure.
  ['A refund of $45.20 has been credited to your card ending 3301 and debited again.', null],
  ['I spent $45.20 at COSTA COFFEE.', null],
  ['$45.20', null],
  ['$45.20 at COSTA COFFEE', null],
  ['When you spent $45.20 at COSTA COFFEE you earned 10 points.', null],
  ['Card payment of $45.20 to your loan using card ending 3301.', null],
  ['Your $250.00 payment to your credit card was sent.', null],
  ['Your $250.00 payment to Chase card ending in 1234 was sent.', null],
];

/** Texts that must stay silent: [text, source]. */
const SILENT = [
  // Declined.
  ['Wells Fargo: A purchase of $89.00 at WALMART SUPERCENTER with card ending in 1234 was declined on 09/22/26 due to insufficient funds.', 'NA-US-WF-DECL-1'],
  ['Capital One: A charge of $23.18 at TARGET was declined on your card ending in 5521.', 'WW-US-NEG-DECLINED-30'],
  ['A $212.30 transaction at BESTBUY.COM was declined on your card ending in 4821.', 'US-DECLINE-10'],
  ["TD Alert: A purchase of $210.45 at BEST BUY #977 on your TD Visa ending in 5678 was declined on Sep 29. If this wasn't you, call 1-800-983-8472.", 'NA-CA-TD-DECL-1'],
  ['ANZ: A $129.00 transaction at JB HI-FI ONLINE on your card ending 2211 was declined on 24/09/2026 due to insufficient funds.', 'UKANZ-AU-ANZ-DECL-1'],
  ["Nationwide: You've made a debit card payment of £31.50 at BOOTS 0212 but it was declined.", 'U-SEMANTICS-13'],
  ["Declined: £18.99 at Deliveroo\nYou don't have enough money in your account. Top up and try again.", 'UKANZ-GB-MONZO-DECL-1'],
  ['Betaling van € 14,25 aan ALBERT HEIJN met pas ****9902 is mislukt.', 'BH-NL-NEG-DECLINED-56'],
  ['Zahlung abgelehnt: 89,99 € bei ZALANDO SE. Grund: Nicht genügend Guthaben auf deinem Hauptkonto.', 'EU-DE-N26-2'],
  ['Operación denegada: compra de 210,00 € en EL CORTE INGLES con tu tarjeta *4821. Saldo insuficiente.', 'ES-DECL-6'],
  // Pending, or only held.
  ['Pending transaction of $89.00 at QANTAS AIRWAYS on your card ending 4821.', 'AU-NAB-PEND-4'],
  ['Fifth Harbor Bank: A pre-authorisation of $75.00 was made at GRAND HOTEL on your card ending in 1209.', 'U-SEMANTICS-14'],
  ['Fifth Harbor Bank: A charge of $64.00 at EXAMPLE CAFE is pending on your card ending in 1209.', 'U-SEMANTICS-21'],
  ['Capital One: A $175.00 pre-authorization from MARRIOTT HOTELS was placed on your Venture card ending in 1234. The final amount will post when the merchant completes the transaction.', 'NA-US-CAPONE-HOLD-1'],
  ['Westpac: A pending authorisation of $150.00 from AMPOL CHATSWOOD has been placed on your card ending 5521. The final amount may differ once the transaction is processed.', 'UKANZ-AU-WBC-HOLD-1'],
  // A one-time code beside the amount.
  ['Lloyds: Your code is 418290 to approve a payment of £320.00 to ARGOS. Never share this code, not even with us.', 'GB-LLOYDS-OTP-7'],
  ['BofA: Your code to approve a $500.00 Zelle® payment to KEVIN PARK is 621834. Do NOT share it. BofA will NEVER call you for it.', 'NA-US-BOFA-OTP-1'],
  ["Santander: This OTP is to MAKE A NEW PAYMENT of £150.00 to account ending 6621. Call us on 0800 000 9065 if this wasn't you. Don't share this code with anyone, not even Santander. 482915", 'UKANZ-GB-SANT-OTP-1'],
  ['Your NetCode is 482019. Use it to confirm a $1,500.00 transfer to J CITIZEN. Never share it, CommBank will never ask you for it.', 'UKANZ-AU-CBA-OTP-1'],
  ['NetCode: 552810. Use this code to complete your transfer of $500.00. Never share your NetCode.', 'AU-OTP-5'],
  ['Westpac: Your code 45678 for BPAY payment of $92.15 to ORIGIN ENERGY. Do not share this code.', 'U-POLICY-15'],
  ['Betaling van € 45,00 met pas ****9902 bij BOL.COM. Je verificatiecode is 482913.', 'RT-NL-OTP-24'],
  // Due, scheduled or only possible.
  ['Citi Alert: Reminder - your payment of $35.00 for card ending in 5678 is due on 10/18/2026.', 'NA-US-CITI-DUE-1'],
  ['Barclaycard: Your minimum payment of £25.00 is due on 10/10/26. Statement balance £612.40. Pay easily in the Barclaycard app.', 'UKANZ-GB-BCARD-REM-1'],
  ['Nationwide: A Direct Debit of £38.99 to SKY UK LIMITED is due to be paid from your FlexDirect account ending 7731 on 09/10/26. Make sure you have enough money in your account.', 'UKANZ-GB-NWIDE-SCHED-1'],
  ['Chase: Your $120.00 payment to CON EDISON is scheduled to be sent on Oct 15, 2026 from your account ending in 4821.', 'NA-US-CHASE-SCHED-1'],
  ['Barclays: A payment of £18.40 to THAMES WATER is due on 15/10.', 'WW-GB-NEG-FUTURE-33'],
  ['Fifth Harbor Bank: A $52.00 transaction will be made on 11/05/2026 on your card ending in 1209.', 'U-SEMANTICS-15'],
  ['Wells Fargo: Your bill payment of $85.00 to CITY WATER is due on 10/10/2026.', 'U-SEMANTICS-27'],
  ['Fifth Harbor Bank: A deposit of $500.00 will be made to your account on 12/10/2026.', 'U-SEMANTICS-29'],
  ['Fifth Harbor Bank: If a deposit of $2,000.00 was made to your account, please verify it in the app.', 'U-SEMANTICS-30'],
  ['Fifth Harbor Bank: Your available balance is $312.40 after a payment of $25.00 to ACME was scheduled.', 'U-SEMANTICS-31'],
  // Offers.
  ['Amex Offers: Spend $50 or more at Walmart+ and get $10 back, up to 1 time. Add to Card by 10/31/2026.', 'NA-US-AMEX-OFFER-1'],
  ['Spread the cost of your €1,450.00 purchase at HARVEY NORMAN over 12 months. Tap to see your plan.', 'RT2-IE-NEG-INSTALMENT-12'],
  // The bank is asking, or the text is a published scam.
  ['Chase Fraud Alert: Did you attempt a $512.33 purchase at BEST BUY on card ending in 9876? Reply YES or NO. Msg&data rates may apply. To opt out reply STOP.', 'NA-US-CHASE-FRAUD-1'],
  ["HSBC UK: Did you try to pay £249.99 at CURRYS ONLINE with your card ending 1234? Reply Y if this was you or N if not. We've put a temporary block on your card until we hear from you.", 'UKANZ-GB-HSBC-SEC-1'],
  ["Barclays: Debit card purchase of £23.40 at GREGGS 0412 on 04/10/2026 from your account ending 7781. Don't recognise it? Click https://barclays-secure.example/dispute", 'U-POLICY-12'],
  ['Barclays: Do you recognise this £23.40 payment at GREGGS 0412? Reply Y or N.', 'U-POLICY-13'],
  ['Fifth Harbor Bank: Did you make a $120.00 transaction at EXAMPLE STORE? Reply YES or NO.', 'U-SEMANTICS-16'],
  ['Fifth Harbor Bank: A $120.00 transaction was made at EXAMPLE STORE. Was this you? Reply Y or N.', 'U-SEMANTICS-17'],
  ['Free MSG: The FMBank Fraud Center $201.45 on card 1234 at Shopsmart. If valid reply YES, fraud NO. To Opt Out, STOP.', 'us-15'],
  ['Free MSG: 7 17 Credit Union Debit Fraud Center 8772538962$201.45 on card 1111 at Walmart. If valid reply YES, fraud NO. To Opt Out, STOP.', 'us-16'],
  ['Free Msg: 7 17 CU Fraud Dept: Suspicious txn on acct 1111: $209.99 WALMART. If authorized reply YES, otherwise NO. To Opt Out reply STOP.', 'us-17'],
  ['A withdrawal of £1566.04 has been made from your account. If this wasn’t you please call the fraud team on XXXX XXX XXXX immediately.', 'gb-02'],
  // Asked for, or sent back.
  ['Revolut: You sent a request for £30.00 to ALEX MORGAN.', 'U-SEMANTICS-24'],
  ["Revolut: You've sent £45.00 to DANA LEE but the payment was returned.", 'U-SEMANTICS-26'],
  // A balance, not a payment.
  ['Chase: Your available balance in account ending 4821 is $48.22, which is below your $100.00 alert setting.', 'US-LOWBAL-8'],
  ['Barclays: Your balance for account ending 4821 is £1,204.33 as at 7:00am 10 Oct. Available funds £1,154.33.', 'GB-BARCLAYS-BAL-3'],
  ['BofA: The balance in your account ending in 4455 is $1,245.67 as of 09/28/2026.', 'NA-US-BOFA-BAL-1'],
  // The figure or the wording is unclear. The parser holds these too.
  ['Chase: Purchase of $23.450 made with your card ending 7731 at SODIMAC on 06/10/2026.', 'U-POLICY-72'],
  ['You spent $85.00 on a Nike order.', 'RT-US-INFORMATIONAL-48'],
  ['You paid $200.00 as a Gift.', 'RT-US-INFORMATIONAL-49'],
  ['You paid $60.00 a Bob for the tickets.', 'RT-US-INFORMATIONAL-50'],
  // Money out, though it says deposited.
  ['TD Alert: Your INTERAC e-Transfer of $80.00 to PAUL MARTIN was deposited on Sep 28.', 'NA-CA-TD-ETR-SENT-1'],
  // Transfers to a person or a payee. The app itself sends no notice for these (charge-alert.ts), so neither does the banner.
  ["Chase: You sent $45.00 to MARIA GARCIA with Zelle® on Sep 14, 2026. Ref# 7XK2P9QJ. If you didn't make this payment, call 1-877-242-7372.", 'NA-US-CHASE-ZELLE-1'],
  ['Venmo: You paid Sarah Lee $25.00 for "concert tix". Transaction ID 4128830917.', 'NA-US-VENMO-SENT-1'],
  ["HSBC UK: You've sent £45.00 to J SMITH from your account ending 1234 on 15 Sep 2026. If you didn't make this payment, call us on 03457 000 000.", 'UKANZ-GB-HSBC-FPS-1'],
  ['Bank of Ireland: You sent €250.00 to SEAN MURPHY from your Current Account ending 1188 on 16/09/2026. Ref: Stag do', 'UKANZ-IE-BOI-SEPA-1'],
  ["CommBank: You've sent $120.00 to JANE CITIZEN (PayID jane.c@example.com) via Osko on 18/09/2026. Description: Rent share. Receipt No. N0918274635", 'UKANZ-AU-CBA-PAYID-1'],
  ["Revolut: You've sent £60.00 to ALEX MORGAN from your account ending 6201 on 05/10/2026.", 'U-SEMANTICS-7'],
  ['Payvia: You paid Priya Shah $90.00 for rent share. Payment ID 7710022.', 'U-SEMANTICS-9'],
  ['You paid Alex Kim $24.00 for 🍕', 'US-VENMO-7'],
  ['Sie haben eine Zahlung über 34,90 € an Zalando SE gesendet.', 'DE-PAYPAL-8'],
  ['Barclays: You paid £18.40 to THAMES WATER from your account ending 1102.', 'WW-GB-BILL-9'],
  ['Kiwibank: $85.00 was paid to A WILLIAMS from your Everyday account ending 012 on 22/09/2026. Particulars: Flatmate Code: Power Ref: SEPT', 'UKANZ-NZ-KIWI-TFR-1'],
];

/** A genuine alert, and what may follow it. */
const GENUINE = 'You spent $45.20 at COSTA COFFEE with your card ending 3301';
/** Each of these takes the payment back, questions it, delays it, totals it or sells something. */
const TAKEN_BACK = [
  '. This was declined.', '. It did not go through.', '. The payment was not taken.', '. This was not approved.', '. This was refused.', '. This was rejected.', '. This was unsuccessful.', '. Insufficient funds.',
  '. This has been reversed.', '. A reversal was made.', '. This has been cancelled.', '. This was voided.', '. The amount was returned.', '. It bounced.', '. We stopped this payment.', '. We couldn\'t process this.', '. We were unable to complete it.',
  '. This is pending.', '. This is on hold.', '. A hold was placed on your account.', '. This is only an authorisation.', '. Payment in progress.', '. This is awaiting approval.', '. The final amount may change.', '. It hasn\'t been taken yet.',
  '. It will be taken on 12 Oct.', '. This is an upcoming payment.', '. This is a standing order.', '. It must be paid by 12 Oct.', '. This is a reminder.', '. Payment due 12 Oct.', '. Your statement is ready.',
  '. Was this you?', '. Is this you?', '. Did you make this purchase?', '. Reply YES or NO.', '. Reply Y if this was you.', '. If valid, ignore this.', '. Please confirm this payment.', '. Please approve this in your app.', '. We noticed unusual activity.', '. This was a suspicious transaction.', '. This is under review.', '. We flagged this payment.', '. This was sent by mistake.', '. A dispute was raised.',
  '. Your one-time code is 123456.', '. Code 448812', '. Use code 448812 to approve.', '. Never share this code.', '. Your passcode is 4488.',
  '. Get 20% off your next purchase.', '. You earned cash back.', '. Congrats! You unlocked a reward.', '. Spend another $20 to unlock a reward.', '. New offers for you.', '. You are eligible for a refund.', '. Claim your refund.',
  '. Click the link below.', '. If you did not make this visit chase-verify.com/x.', '. See www.chase-secure.com', '. Visit https://chase.example', '. Update your details.', '. Your card is now locked.', '. Your account has been frozen.',
  ' in total.', ' this month.', ' in October.', ' since 1 October.', ' in the last 30 days.', ' over the last week.', ' on average.', ' today.', '?',
];
/** Banks add these to real alerts. They change nothing. */
const HARMLESS = [
  '.', '. Not you? Call 800.432.1000.', '. Don\'t recognise it? Call 0800 000 9065.', '. Didn\'t make this purchase? Call 1-800-950-5114.', '. If this was not you, call us.', '. Questions? Call 1-800-227-4825.', '. Need help? Call 0800 000 1111.',
  '. Reply STOP to cancel alerts.', '. Text STOP to end alerts.', '. Your balance is now $1,045.18.', '. Available balance: $1,312.55.', '. Credit limit increased to $5,000.', '. Your daily spending limit has been updated.', '. Earn 5% back on groceries.', '. If you received this message in error, contact us.',
  ' on 05/10/2026 at 08:14.', ' on Oct 5, 2026 at 8:14 AM ET.',
];

/** [sender, whether a symbol banner may be shown]. The parser holds the same ones back. */
const SENDERS = [
  ['24273', true], ['692484', true], ['Chase', true], ['Barclays', true], ['U.S. Bank', true], ['AD-HDFCBK', true], ['CreditAgri', true], ['ING', true],
  ['+447700900123', false], ['447700900123', false], ['1 (800) 555-0100', false], ['0800 000 1111', false], ['alerts@bank.example', false],
  ['INFO', false], ['Alerts', false], ['AD-INFO', false], ['SMS', false], ['Bank', false], ['', false],
];

/** Long texts built to make a careless pattern take forever, by name. */
function hostile(length) {
  const fill = (s) => s.repeat(Math.ceil(length / s.length)).slice(0, length);
  return {
    digits: fill('1'), commas: `$${fill('111,')}`, spacedDigits: `${fill('111 ')}€`, dots: `${fill('1.111')},11 €`, signs: fill('$'), signedOnes: fill('$1'), stars: fill('*·•'), starsThenSign: `${fill('*. ')}€`,
    letters: fill('a'), words: fill('word '), sentences: fill('. you have paid '), punctuation: fill('.;:!'), newlines: fill('\n'), marks: fill('\u200e'), hardSpaces: fill('\u00a0'),
    payee: `Your $1.00 payment to ${fill('abc def ')}`, payeeDots: `You paid $1.00 to ${fill('a.b')}`, charge: `A charge of $1.00 at ${fill('shop ')}was`, cards: `Your ${fill('card ')}was used for $1.00 at X`,
    ats: `You spent $1.00 at ${fill('at ')}`, shop: `You spent $1.00 at ${fill('A&B-')}`, question: `You spent $1.00 at ${fill('x')}?`, ending: `You spent $1.00 at X card ${fill('- ')}`, from: `A refund of $1.00 from ${fill('ab ')}`,
    hosts: fill('a-'), hostDots: `${fill('a.')}/`, codes: fill('code 12'), months: fill('in '), german: `Du hast 1,00 € bei ${fill('ab ')}bezahlt x`, french: `Retrait DAB de 1,00 € le 18/09/2026${fill(' à 1')}`, arabic: fill('درهم '),
  };
}

/** The whole table as [text, amount the banner shows or null]. */
const texts = () => [
  ...[...SPENT, ...RECEIVED, ...TRAPS].map(([body, shown]) => [body, shown]),
  ...AMOUNTS.map(([written, shown]) => [FRAME.replace('{}', () => written), shown]),
  ...SILENT.map(([body]) => [body, null]),
  ...TAKEN_BACK.map((more) => [GENUINE + more, null]),
  ...HARMLESS.map((more) => [GENUINE + more, '$45.20']),
];

module.exports = { SPENT, RECEIVED, FRAME, AMOUNTS, TRAPS, SILENT, GENUINE, TAKEN_BACK, HARMLESS, SENDERS, hostile, texts };
