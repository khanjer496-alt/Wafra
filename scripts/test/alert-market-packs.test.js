const { inspectMarketAlert } = require('./build/alert-semantics.js');
const {
  runMarketBenchmark,
} = require('./build/alert-rollout.js');

let pass = 0;
let fail = 0;
const ok = (name, condition, detail) => {
  if (condition) {
    pass += 1;
    console.log(`✓ ${name}`);
  } else {
    fail += 1;
    console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

const firstWaveMarkets = ['BH', 'DE', 'EG', 'ES', 'FR', 'GB', 'IN', 'IT', 'JO', 'KW', 'NL', 'OM', 'QA', 'US'];
ok('all first-wave markets are reachable through the review interface',
  firstWaveMarkets.every((market) => inspectMarketAlert('Bank notice', market).market === market));
const secondWaveMarkets = ['CA', 'AU', 'BR', 'MX', 'SG'];
ok('all second-wave markets are reachable through the review interface',
  secondWaveMarkets.every((market) => inspectMarketAlert('Bank notice', market).market === market));

{
  const rails = [
    ['CA', 'Interac e-Transfer CAD 20.00 was credited to your account.', 'transfer', 'credit'],
    ['AU', 'Osko AUD 20.00 was credited to your account.', 'transfer', 'credit'],
    ['BR', 'transferência Pix BRL 20,00 creditada na sua conta.', 'transfer', 'credit'],
    ['MX', 'transferencia SPEI MXN 20.00 abonado en tu cuenta.', 'transfer', 'credit'],
    ['SG', 'PayNow transfer SGD 20.00 was credited to your account.', 'transfer', 'credit'],
  ];
  for (const [market, source, family, direction] of rails) {
    const result = inspectMarketAlert(source, market);
    ok(`${market}: local instant-payment rail is semantic evidence without enabling import`,
      result.family === family && result.direction === direction && result.decision === 'review',
      JSON.stringify({ status: result.status, family: result.family, direction: result.direction }));
  }

  const interacRequest = inspectMarketAlert(
    'RBC: Interac e-Transfer request for CAD 50.00 received. Approve it in your banking app.',
    'CA',
  );
  ok('a received Interac request is lifecycle information, not incoming money',
    interacRequest.status === 'informational' && interacRequest.decision === 'refuse' &&
      interacRequest.direction === 'none', JSON.stringify(interacRequest.status));

  const pad = inspectMarketAlert('Pre-authorized debit CAD 45.00 was debited from your account.', 'CA');
  ok('a Canadian pre-authorized debit is a completed recurring debit, not an authorization hold',
    pad.status === 'posted' && pad.direction === 'debit' && pad.family === 'recurring-payment',
    JSON.stringify({ status: pad.status, family: pad.family, direction: pad.direction }));
}

// Pending, held and requested money is never a completed posting, in any of
// the second-wave languages, whichever market pack reads it.
{
  const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
  const neverPosted = [
    ['BR', 'Itaú: compra com cartão BRL 89,90 em MERCADO TESTE pendente.'],
    ['BR', 'Pix de BRL 150,00 em processamento.'],
    ['BR', 'Compra aprovada BRL 45,00 aguardando confirmação.'],
    ['BR', 'Você recebeu uma solicitação de pagamento Pix de BRL 80,00.'],
    ['BR', 'Pré-autorização BRL 300,00 no HOTEL TESTE.'],
    ['BR', 'Compra com cartão BRL 20,00 não aprovada.'],
    ['BR', 'Pix BRL 20,00 não foi concluído.'],
    ['MX', 'Banorte: compra MXN 1,250.00 SUPERMERCADO pendiente. Tarjeta terminación 1234.'],
    ['MX', 'Compra MXN 500.00 pendiente de autorización en TIENDA.'],
    ['MX', 'Tienes una solicitud de pago CoDi por MXN 200.00.'],
    ['MX', 'Transferencia SPEI MXN 900.00 en proceso.'],
    ['MX', 'Compra MXN 90.00 en TIENDA rechazada.'],
    ['MX', 'Compra MXN 90.00 en TIENDA no autorizada.'],
    ['MX', 'Banorte: ¿Reconoces esta compra por MXN 500.00 en TIENDA? Tarjeta terminación 1234.'],
    ['MX', 'Obtén 10% de descuento en tu próxima compra de MXN 500.00 con tu tarjeta Banorte.'],
    ['BR', 'Itaú: você reconhece esta compra de BRL 300,00 em LOJA TESTE?'],
    // Documented template headings carry no completion verb, and the same
    // headings open the holds/requests/reversals/questions/limits below.
    ['BR', 'Itaú: compra com cartão BRL 89,90 em MERCADO TESTE.'],
    ['MX', 'Banorte: 18/09 compra MXN 1,250.00 SUPERMERCADO. Tarjeta terminación 1234.'],
    ['SG', 'DBS Bank: PayNow outgoing SGD 88.00 to SAMPLE PAYEE.'],
    ['MX', 'Banorte: Solicitud de compra por MXN 250.00 en OXXO tarjeta 1234'],
    ['MX', 'Banorte: Compra por MXN 250.00 en OXXO tarjeta 1234 requiere tu autorización'],
    ['MX', 'Banorte: ¿Reconoces la compra por MXN 250.00 en OXXO con tarjeta 1234?'],
    ['MX', 'Banorte: Promoción: compra a meses sin intereses con tu tarjeta desde MXN 250.00'],
    ['MX', 'Banorte: Compra por MXN 250.00 en OXXO con tarjeta terminación 1234 no procede'],
    ['MX', 'Banorte: Compra por MXN 250.00 en OXXO con tarjeta terminación 1234 retenida'],
    ['MX', 'Banorte: Compra por MXN 250.00 en OXXO con tarjeta terminación 1234 se cargará mañana'],
    ['MX', 'Banorte: Devolución por MXN 250.00 se abonará en 5 días'],
    ['MX', 'Banorte: Cargo recurrente por MXN 199.00 de NETFLIX no aplicado'],
    ['SG', 'DBS: PayNow outgoing limit changed to SGD 5,000.00'],
    ['SG', 'DBS: PayNow outgoing SGD 50.00 to JOHN on hold for review'],
    ['SG', 'DBS: Online card transaction limit set to SGD 500.00'],
    ['SG', 'DBS: Online card transaction of SGD 45.00 at AMAZON requires your approval in digibank app'],
    ['SG', 'DBS: Did you make this online card transaction of SGD 45.00 at AMAZON? Reply Y/N'],
    ['SG', 'DBS: Local card transaction SGD 45.00 at SHELL is being authorised'],
    ['BR', 'Itau: Compra com cartão final 1234 de R$ 50,00 em MERCADO será debitada'],
    ['BR', 'Itau: Compra com cartão final 1234 de R$ 50,00 em MERCADO aguarda aprovação'],
    ['BR', 'Você reconhece a compra com cartão de R$ 50,00 em LOJA?'],
    ['AU', 'Osko: AUD 50.00 from John has not been received'],
    ['AU', 'Osko payment of AUD 50.00 could not be received from John'],
    ['CA', 'RBC: Purchase of CAD 45.00 at ESSO is pending, nothing was charged yet'],
    ['ES', 'Compra con tarjeta EUR 45,00 pendiente en EJEMPLO.'],
    ['US', 'Card purchase USD 48.20 at SAMPLE GAS is pending authorization.'],
    ['US', 'Zelle payment USD 125.00 is pending acceptance by the recipient.'],
    ['US', 'Chase fraud alert: Did you make this purchase of USD 120.00 at SAMPLE SHOP?'],
    ['CA', 'TD Canada Trust: Interac e-Transfer request for CAD 50.00 received. Accept the request to pay.'],
    ['AU', 'ANZ: PayTo agreement request AUD 30.00 received. Approve it in the app.'],
    ['SG', 'DBS Bank: Card transaction SGD 30.00 pending authorisation.'],
  ];
  const markets = [...firstWaveMarkets, ...secondWaveMarkets];
  for (const [home, source] of neverPosted) {
    const posted = markets.filter((market) => inspectMarketAlert(source, market).status === 'posted');
    ok(`${home}: pending/request/declined is never posted in any market pack — ${source}`,
      posted.length === 0, posted.join(','));
    for (const market of [undefined, home]) {
      const event = inspectUniversalBankEvent(source, market ? { market } : {});
      ok(`${home}: universal parser keeps it off the ledger (${market ?? 'no market'}) — ${source}`,
        event.status !== 'posted', JSON.stringify({ status: event.status, decision: event.decision }));
    }
  }

  const settled = [
    ['BR', 'Itaú: compra com cartão BRL 89,90 em MERCADO TESTE foi debitada.', 'debit', 'purchase'],
    ['BR', 'Pix BRL 20,00 recebido na sua conta.', 'credit', 'transfer'],
    ['BR', 'Saque BRL 200,00 debitado da sua conta.', 'debit', 'cash-withdrawal'],
    ['BR', 'Estorno BRL 35,00 creditado no seu cartão.', 'credit', 'refund'],
    ['MX', 'Banorte: compra realizada por MXN 1,250.00 en SUPERMERCADO. Tarjeta terminación 1234.', 'debit', 'purchase'],
    ['MX', 'Retiro de efectivo MXN 500.00 cargado a tu cuenta.', 'debit', 'cash-withdrawal'],
    ['SG', 'DBS Bank: PayNow transfer SGD 88.00 to SAMPLE PAYEE was debited from your account.', 'debit', 'transfer'],
  ];
  for (const [market, source, direction, family] of settled) {
    const result = inspectMarketAlert(source, market);
    ok(`${market}: completed local-language alert is a reviewable posting — ${source}`,
      result.status === 'posted' && result.decision === 'review' &&
        result.direction === direction && result.family === family,
      JSON.stringify({ status: result.status, family: result.family, direction: result.direction }));
  }

  {
    const reversal = inspectMarketAlert('Itau: Compra com cartão final 1234 de R$ 50,00 em MERCADO foi estornada', 'BR');
    ok('a Brazilian card reversal is never a purchase debit',
      reversal.direction !== 'debit' && reversal.family !== 'purchase',
      JSON.stringify({ status: reversal.status, family: reversal.family, direction: reversal.direction }));
  }

  // Market-scoped vocabulary never leaks: Spanish "compra"/Portuguese "saque"
  // do not change how a first-wave pack reads the same text.
  for (const source of ['Compra MXN 20.00 en TIENDA.', 'Saque BRL 200,00 debitado da sua conta.']) {
    const readings = firstWaveMarkets.map((market) => inspectMarketAlert(source, market));
    ok(`second-wave vocabulary is not a first-wave posting — ${source}`,
      readings.every((reading) => reading.status !== 'posted' || reading.family !== 'purchase'),
      JSON.stringify(readings.map((reading) => `${reading.market}:${reading.status}/${reading.family}`)));
  }
}

{
  const identified = inspectMarketAlert(
    'HDFC Bank card purchase INR 42.10 was debited at SAMPLE SHOP',
    'IN',
    { sender: 'HDFC-BK' },
  );
  const conflict = inspectMarketAlert(
    'Bank of America card charged USD 5.00 at SAMPLE SHOP',
    'US',
    { sender: 'WELLSFARGO' },
  );
  ok('sender and content can identify an institution without bypassing review safety',
    identified.institution.decision === 'identified' &&
    identified.institution.institution === 'hdfc-bank' &&
    identified.decision === 'review', JSON.stringify(identified.institution));
  ok('conflicting institution evidence remains ambiguous',
    conflict.institution.decision === 'ambiguous' &&
    conflict.institution.institution === null &&
    conflict.institution.reasons.includes('sender-body-conflict'),
    JSON.stringify(conflict.institution));
  ok('institution evidence never retains the raw alert or sender',
    !JSON.stringify(identified.institution).includes('SAMPLE SHOP') &&
    !JSON.stringify(identified.institution).includes('HDFC-BK'),
    JSON.stringify(identified.institution));
}

{
  const result = inspectMarketAlert('Rs. 1,25,000.50 debited through UPI fund transfer to RAVI', 'IN');
  ok('India pack scopes Rs. to INR and preserves Indian grouping',
    result.decision === 'review' && result.family === 'transfer' &&
    result.direction === 'debit' && result.rail === 'upi' &&
    result.draft.candidates[0]?.currency === 'INR' &&
    result.draft.candidates[0]?.minorUnits === '12500050', JSON.stringify(result));

  const lowercase = inspectMarketAlert('rs 500.00 debited through UPI to SHOP', 'IN');
  ok('India-scoped Rs alias outranks the globally ambiguous symbol',
    lowercase.draft.candidates[0]?.currency === 'INR' &&
    lowercase.draft.candidates[0]?.currencyCandidates.join(',') === 'INR',
    JSON.stringify(lowercase));

  const groupedInteger = inspectMarketAlert('Rs. 1,25,000 debited for a purchase', 'IN');
  ok('Indian grouped integers parse without requiring a decimal fraction',
    groupedInteger.draft.candidates[0]?.minorUnits === '12500000',
    JSON.stringify(groupedInteger));

  const hindiPurchase = inspectMarketAlert('कार्ड खरीद INR 1,250.50 डेबिट किया गया', 'IN');
  const hindiDecline = inspectMarketAlert('कार्ड भुगतान INR 500.00 अस्वीकृत', 'IN');
  ok('Hindi posted card activity is reviewable with exact INR money',
    hindiPurchase.decision === 'review' && hindiPurchase.status === 'posted' &&
    hindiPurchase.family === 'purchase' && hindiPurchase.direction === 'debit' &&
    hindiPurchase.draft.candidates[0]?.minorUnits === '125050',
    JSON.stringify(hindiPurchase));
  ok('Hindi failed activity is never posted',
    hindiDecline.status === 'failed' && hindiDecline.decision === 'refuse',
    JSON.stringify(hindiDecline));
}

{
  const usdFraction = inspectMarketAlert('Card charged USD 10.5 at SHOP', 'US');
  const kwdFraction = inspectMarketAlert('Card charged KWD 1.2 at SHOP', 'KW');
  const scopedDollar = inspectMarketAlert('Card charged $10.50 at SHOP', 'US');
  ok('short decimal fractions pad to the currency exponent',
    usdFraction.draft.candidates[0]?.minorUnits === '1050' &&
    kwdFraction.draft.candidates[0]?.minorUnits === '1200',
    `${JSON.stringify(usdFraction)} | ${JSON.stringify(kwdFraction)}`);
  ok('US market context narrows dollar symbol to USD',
    scopedDollar.draft.candidates[0]?.currency === 'USD', JSON.stringify(scopedDollar));
}

for (const [label, text] of [
  ['UPI collect request', 'UPI collect request for INR 500.00. Amount will be debited if approved.'],
  ['AutoPay pre-debit', 'UPI AutoPay pre-debit notice: INR 299.00 will be debited tomorrow.'],
  ['OTP authorization', 'OTP 445566 approves purchase INR 900.00. Do not share.'],
  ['decline', 'Your AEPS cash withdrawal of INR 500.00 was declined.'],
]) {
  const result = inspectMarketAlert(text, 'IN');
  ok(`${label} is never treated as posted spending`,
    result.decision === 'refuse' && result.status !== 'posted', JSON.stringify(result));
}

{
  const result = inspectMarketAlert('Card purchase KD 1,234.567 was debited at SHOP', 'KW');
  ok('Kuwait pack uses the KWD three-decimal exponent',
    result.decision === 'review' && result.draft.candidates[0]?.currency === 'KWD' &&
    result.draft.candidates[0]?.minorUnits === '1234567', JSON.stringify(result));
  ok('a payment rail alone is not classified as a transfer',
    inspectMarketAlert('Card purchase KD 12.000 was debited through KNET', 'KW').family === 'purchase');
}

{
  const result = inspectMarketAlert(
    'Card purchase USD 20.00 was debited at SHOP. Available balance USD 800.00', 'US',
  );
  ok('a trailing balance does not suppress a posted transaction',
    result.status === 'posted' && result.family === 'purchase' &&
    result.moneyRoles.join(',') === 'transaction,balance' &&
    result.primaryCandidateIndex === 0, JSON.stringify(result));
}

{
  const result = inspectMarketAlert('تم الخصم د.ب ١٢٫٣٤٥ لشراء بالبطاقة', 'BH');
  ok('Bahrain pack grounds Arabic digits and BHD alias',
    result.decision === 'review' && result.direction === 'debit' &&
    result.draft.candidates[0]?.currency === 'BHD', JSON.stringify(result));
}

for (const [market, text, family, direction] of [
  ['FR', 'Paiement par carte débité de EUR 12,34 chez BOUTIQUE', 'purchase', 'debit'],
  ['DE', 'Kartenzahlung EUR 12,34 wurde belastet', 'purchase', 'debit'],
  ['ES', 'Compra con tarjeta por EUR 12,34 cargado', 'purchase', 'debit'],
  ['IT', 'Pagamento con carta EUR 12,34 addebitato', 'purchase', 'debit'],
  ['NL', 'EUR 12,34 afgeschreven voor een pasbetaling', 'purchase', 'debit'],
]) {
  const result = inspectMarketAlert(text, market);
  ok(`${market} localized posted purchase stays review-only`,
    result.decision === 'review' && result.family === family && result.direction === direction,
    JSON.stringify(result));
}

for (const [market, text] of [
  ['FR', 'Paiement par carte EUR 10,00 refusé'],
  ['DE', 'Kartenzahlung EUR 10,00 abgelehnt'],
  ['ES', 'Compra con tarjeta EUR 10,00 rechazado'],
  ['IT', 'Pagamento con carta EUR 10,00 rifiutato'],
  ['NL', 'Pasbetaling EUR 10,00 geweigerd'],
]) {
  const result = inspectMarketAlert(text, market);
  ok(`${market} localized failure is never posted`,
    result.status === 'failed' && result.decision === 'refuse', JSON.stringify(result));
}

{
  const directDebit = inspectMarketAlert('Lastschrift EUR 25,00 wurde abgebucht', 'DE');
  ok('one German direct debit is evidence, not automatically a subscription',
    directDebit.status === 'posted' && directDebit.family !== 'recurring-payment' &&
    directDebit.eventEvidence.scheduledDebit?.scheme === 'sepa-direct-debit',
    JSON.stringify(directDebit));
}

for (const [market, text, currency, minorUnits] of [
  ['QA', 'تم الخصم ر.ق ١٢٫٣٤ لشراء بالبطاقة', 'QAR', '1234'],
  ['OM', 'تم الخصم ر.ع ١٢٫٣٤٥ لشراء بالبطاقة', 'OMR', '12345'],
  ['EG', 'تم الخصم ج.م ١٢٫٣٤ لشراء بالبطاقة', 'EGP', '1234'],
  ['JO', 'تم الخصم د.أ ١٢٫٣٤٥ لشراء بالبطاقة', 'JOD', '12345'],
]) {
  const result = inspectMarketAlert(text, market);
  ok(`${market} Arabic alias and exponent stay market-scoped`,
    result.decision === 'review' && result.draft.candidates[0]?.currency === currency &&
    result.draft.candidates[0]?.interpretations.some(
      (item) => item.currency === currency && item.minorUnits === minorUnits,
    ), JSON.stringify(result));
}

for (const [label, market, text, family] of [
  ['fee', 'US', 'Annual fee USD 50.00 was charged', 'fee'],
  ['refund', 'US', 'Refunded USD 12.00 to your card', 'refund'],
  ['utility', 'GB', 'GBP 40.00 was debited for an energy bill', 'utility'],
  ['transfer', 'IN', 'INR 500.00 sent by fund transfer', 'transfer'],
]) {
  const result = inspectMarketAlert(text, market);
  ok(`${label} family requires explicit evidence`,
    result.decision === 'review' && result.family === family, JSON.stringify(result));
}

{
  const outbound = inspectMarketAlert(
    'USD 100.00 was debited from your account and credited to the beneficiary by bank transfer',
    'US',
  );
  ok('outbound transfer direction follows the user account, not the beneficiary',
    outbound.family === 'transfer' && outbound.direction === 'debit', JSON.stringify(outbound));
}

{
  const statement = inspectMarketAlert('Statement amount due USD 50.00', 'US');
  const genericInvoice = inspectMarketAlert('تم الخصم ر.ق ١٢٫٣٤ فاتورة متجر', 'QA');
  const upiMerchant = inspectMarketAlert('Rs 500.00 debited through UPI to SHOP', 'IN');
  ok('statement due amount remains informational and non-importable',
    statement.status === 'informational' && statement.family === 'statement' &&
    statement.decision === 'refuse', JSON.stringify(statement));
  ok('a generic Arabic invoice is not assumed to be a utility',
    genericInvoice.family !== 'utility', JSON.stringify(genericInvoice));
  ok('UPI rail plus debit does not imply a bank transfer',
    upiMerchant.family !== 'transfer', JSON.stringify(upiMerchant));
}

{
  const oneOff = inspectMarketAlert('Card charged USD 19.99 at STREAMCO', 'US');
  const recurring = inspectMarketAlert('Recurring automatic payment USD 19.99 posted to STREAMCO', 'US');
  ok('a single merchant charge is not called a subscription',
    oneOff.family === 'purchase', JSON.stringify(oneOff));
  ok('explicit posted recurrence may be suggested for review',
    recurring.family === 'recurring-payment' && recurring.decision === 'review',
    JSON.stringify(recurring));
}

{
  const mandate = inspectMarketAlert(
    'UPI AutoPay mandate registered for INR 299.00. UMN XX-REDACTED. Next debit tomorrow.',
    'IN',
  );
  ok('an explicit mandate becomes structured subscription evidence without posting spending',
    mandate.status === 'informational' && mandate.family !== 'recurring-payment' &&
    mandate.decision === 'refuse' &&
    mandate.eventEvidence.scheduledDebit?.subject === 'mandate' &&
    mandate.eventEvidence.scheduledDebit.scheme === 'upi-autopay' &&
    mandate.eventEvidence.scheduledDebit.event === 'created' &&
    mandate.eventEvidence.scheduledDebit.amountRole === 'maximum' &&
    mandate.eventEvidence.scheduledDebit.amountCandidateIndex === 0 &&
    mandate.eventEvidence.scheduledDebit.hasReference === true,
    JSON.stringify(mandate));

  const successfulSetup = inspectMarketAlert(
    'UPI AutoPay e-mandate setup successful for INR 299.00',
    'IN',
  );
  ok('successful mandate setup is lifecycle evidence, never posted money',
    successfulSetup.status === 'informational' &&
      successfulSetup.decision === 'refuse' &&
      successfulSetup.family !== 'recurring-payment' &&
      successfulSetup.eventEvidence.scheduledDebit?.event === 'created',
    JSON.stringify(successfulSetup));

  const bareExecution = inspectMarketAlert(
    'UPI AutoPay mandate executed for INR 299.00. UMN XX-REDACTED.',
    'IN',
  );
  ok('a bare executed lifecycle notice is not proof that money moved',
    bareExecution.status === 'informational' && bareExecution.decision === 'refuse' &&
      bareExecution.eventEvidence.scheduledDebit?.event === 'executed' &&
      bareExecution.eventEvidence.scheduledDebit.amountRole === 'none',
    JSON.stringify(bareExecution));

  const postedExecution = inspectMarketAlert(
    'UPI AutoPay mandate executed and INR 299.00 was debited from your account.',
    'IN',
  );
  ok('an executed mandate needs independent debit evidence before review',
    postedExecution.status === 'posted' && postedExecution.decision === 'review' &&
      postedExecution.eventEvidence.scheduledDebit?.event === 'executed' &&
      postedExecution.eventEvidence.scheduledDebit.amountRole === 'posted',
    JSON.stringify(postedExecution));

  const fundsReleased = inspectMarketAlert(
    'UPI mandate funds unblocked for INR 299.00.',
    'IN',
  );
  ok('released mandate funds are informational and never spending',
    fundsReleased.status === 'informational' && fundsReleased.decision === 'refuse' &&
      fundsReleased.eventEvidence.scheduledDebit?.event === 'funds-released' &&
      fundsReleased.eventEvidence.scheduledDebit.amountRole === 'none',
    JSON.stringify(fundsReleased));

  const cancelled = inspectMarketAlert(
    'Your standing order for GBP 25.00 has been cancelled. Reference REDACTED.',
    'GB',
  );
  ok('a cancelled standing order is evidence only and never a transaction',
    cancelled.status === 'informational' && cancelled.decision === 'refuse' &&
    cancelled.family !== 'recurring-payment' &&
    cancelled.eventEvidence.scheduledDebit?.subject === 'standing-instruction' &&
    cancelled.eventEvidence.scheduledDebit.event === 'cancelled' &&
    cancelled.eventEvidence.scheduledDebit.amountRole === 'none' &&
    cancelled.eventEvidence.scheduledDebit.amountCandidateIndex === null,
    JSON.stringify(cancelled));

  const directDebit = inspectMarketAlert(
    'Direct debit USD 40.00 was debited from account ending 4321 to MERCHANT',
    'US',
  );
  ok('one direct debit is recorded as commitment evidence but not called a subscription',
    directDebit.decision === 'review' && directDebit.family !== 'recurring-payment' &&
    directDebit.eventEvidence.scheduledDebit?.subject === 'direct-debit' &&
    directDebit.eventEvidence.instrument?.kind === 'account' &&
    directDebit.eventEvidence.instrument.last4 === '4321',
    JSON.stringify(directDebit));

  const utilityDebit = inspectMarketAlert(
    'Direct debit GBP 40.00 was debited for an energy bill',
    'GB',
  );
  ok('payment scheme stays separate from the economic utility family',
    utilityDebit.family === 'utility' &&
    utilityDebit.eventEvidence.utility?.event === 'posted' &&
    utilityDebit.eventEvidence.scheduledDebit?.subject === 'direct-debit',
    JSON.stringify(utilityDebit));
}

{
  const cardFee = inspectMarketAlert(
    'Annual card fee USD 50.00 was charged to card ending 9876',
    'US',
  );
  const accountFee = inspectMarketAlert(
    'Monthly account maintenance fee USD 8.00 was debited from account ending 2468',
    'US',
  );
  ok('card fees carry scoped instrument evidence',
    cardFee.family === 'fee' && cardFee.eventEvidence.fee?.scope === 'card' &&
    cardFee.eventEvidence.instrument?.kind === 'card' &&
    cardFee.eventEvidence.instrument.last4 === '9876',
    JSON.stringify(cardFee));
  ok('account fees carry scoped instrument evidence',
    accountFee.family === 'fee' &&
    accountFee.eventEvidence.fee?.scope === 'account' &&
    accountFee.eventEvidence.instrument?.kind === 'account' &&
    accountFee.eventEvidence.instrument.last4 === '2468',
    JSON.stringify(accountFee));

  const scheduledFee = inspectMarketAlert(
    'Annual card fee USD 50.00 will be charged to card ending 9876 next month',
    'US',
  );
  ok('a scheduled fee is evidence but never posted spending',
    scheduledFee.status === 'future' && scheduledFee.decision === 'refuse' &&
    scheduledFee.eventEvidence.fee?.event === 'scheduled',
    JSON.stringify(scheduledFee));
}

{
  const synthetic = [{
    id: 'synthetic-1', market: 'IN', institution: 'synthetic', provenance: 'synthetic',
    channel: 'sms', templateVersion: 'synthetic-v1', split: 'authoring',
    source: 'Card purchase INR 10.00 was debited at SHOP',
    expected: {
      decision: 'review', status: 'posted', family: 'purchase',
      money: { currency: 'INR', minorUnits: '1000', direction: 'debit' },
    },
  }];
  const report = runMarketBenchmark('IN', synthetic);
  ok('synthetic fixtures can never unlock automatic import',
    report.stage === 'review' && report.blockers.includes('not-enough-consented-real-fixtures'));
}

{
  const postedCases = {
    purchase: ['Card purchase GBP 10.00 was debited at SHOP', 'debit'],
    transfer: ['GBP 10.00 was debited by bank transfer to RAVI', 'debit'],
    'cash-withdrawal': ['Cash withdrawal GBP 10.00 was debited at an ATM', 'debit'],
    refund: ['Refunded GBP 10.00 to your card', 'credit'],
    fee: ['Annual fee GBP 10.00 was charged', 'debit'],
    utility: ['GBP 10.00 was debited for an energy bill', 'debit'],
    'recurring-payment': [
      'Recurring automatic payment GBP 10.00 was debited to STREAMCO', 'debit',
    ],
  };
  const informationalCases = {
    statement: 'Statement amount due GBP 10.00',
    balance: 'Available balance GBP 10.00',
    authentication: 'OTP 445566 is your verification code. Do not share.',
  };
  const expectedFor = (family) => {
    if (postedCases[family]) {
      const [source, direction] = postedCases[family];
      return {
        source,
        expected: {
          decision: 'review', status: 'posted', family,
          money: { currency: 'GBP', minorUnits: '1000', direction },
        },
      };
    }
    return {
      source: informationalCases[family],
      expected: { decision: 'refuse', status: 'informational', family, money: null },
    };
  };
  const families = [
    'purchase', 'transfer', 'cash-withdrawal', 'refund', 'fee', 'utility',
    'recurring-payment', 'statement', 'balance', 'authentication',
  ];
  const outcomes = [
    ...Array.from({ length: 20 }, () => ({
      source: 'Card purchase GBP 10.00 was declined',
      expected: { decision: 'refuse', status: 'failed', family: 'purchase', money: null },
    })),
    ...Array.from({ length: 20 }, () => ({
      source: 'Card payment GBP 10.00 will be debited tomorrow',
      expected: { decision: 'refuse', status: 'future', family: 'purchase', money: null },
    })),
    ...Array.from({ length: 260 }, (_, index) => expectedFor(families[index % families.length])),
  ];
  const perfectReal = outcomes.map((outcome, index) => ({
    id: `real-${index}`, market: 'GB', institution: `bank-${index % 5}`,
    channel: 'sms', templateVersion: `held-out-${index}`, split: 'held-out',
    provenance: 'consented-redacted', ...outcome,
    source: `${outcome.source} Ref case-${index}`,
  }));
  const measured = runMarketBenchmark('GB', perfectReal);
  ok('a complete corpus is measured by the shipping inspector, not caller-authored actuals',
    measured.metrics.postedPrecision.ratio === 1 &&
    measured.metrics.postedRecall.ratio === 1 &&
    measured.metrics.statusAccuracy.ratio === 1 &&
    measured.metrics.reviewDecisionRecall.ratio === 1 &&
    measured.metrics.exactMoneyAndDirection.ratio === 1 &&
    measured.metrics.familyPrecision.ratio === 1 &&
    measured.metrics.recurringAlertRecall.ratio === 1 &&
    Object.values(measured.metrics.familyRecall).every((result) => result.ratio === 1),
    JSON.stringify(measured));
  ok('automatic import remains closed until the real dedupe path is benchmarked',
    measured.stage === 'review' && measured.blockers.includes('duplicate-rate-unmeasured'));
  const positiveOnly = perfectReal.map((fixture) => ({
    ...fixture,
    source: `Card purchase GBP 10.00 was debited at SHOP Ref ${fixture.id}`,
    expected: {
      decision: 'review', status: 'posted', family: 'purchase',
      money: { currency: 'GBP', minorUnits: '1000', direction: 'debit' },
    },
  }));
  ok('an all-positive purchase corpus cannot unlock a market',
    runMarketBenchmark('GB', positiveOnly).blockers.includes('not-enough-non-posted-fixtures'));
  const lowRecall = perfectReal.map((fixture, index) => ({
    ...fixture,
    source: fixture.expected.status === 'posted' && index % 2 !== 0
      ? `Bank notice GBP 10.00 Ref ${index}`
      : fixture.source,
  }));
  const lowRecallReport = runMarketBenchmark('GB', lowRecall);
  ok('source text, not a supplied actual field, can close the recall gate',
    lowRecallReport.blockers.includes('posted-recall') &&
    lowRecallReport.failures.some((failure) => failure.reasons.includes('status')));
  const refusedReviews = perfectReal.map((fixture, index) =>
    fixture.expected.decision === 'review'
      ? {
          ...fixture,
          source: `Card charged GBP 10.00 and GBP 11.00 at SHOP. Ref refuse-${index}`,
        }
      : fixture);
  const refusedReviewReport = runMarketBenchmark('GB', refusedReviews);
  ok('legitimate alerts cannot pass rollout while the reviewer refuses them',
    refusedReviewReport.blockers.includes('review-decision-recall') &&
      refusedReviewReport.metrics.reviewDecisionRecall.ratio < 0.95,
    JSON.stringify(refusedReviewReport.metrics.reviewDecisionRecall));
  const noFailed = perfectReal.map((fixture) => ({
    ...fixture,
    expected: fixture.expected.status === 'failed'
      ? { ...fixture.expected, status: 'informational' }
      : fixture.expected,
  }));
  ok('failed and declined held-out examples are mandatory',
    runMarketBenchmark('GB', noFailed).blockers.includes('not-enough-failed-fixtures'));
  const forbidden = perfectReal.map((fixture, index) => index === 40 ? {
    ...fixture,
    expected: { ...fixture.expected, decision: 'refuse' },
  } : fixture);
  const forbiddenReport = runMarketBenchmark('GB', forbidden);
  ok('forbidden review decisions are derived from the inspector result',
    forbiddenReport.blockers.includes('forbidden-import') &&
    forbiddenReport.failures.some((failure) =>
      failure.fixtureRef === 'case-41' && failure.reasons.includes('forbidden-import')));

  const missedRecurring = perfectReal.map((fixture, index) =>
    fixture.expected.family === 'recurring-payment'
      ? {
          ...fixture,
          source: `Card purchase GBP 10.00 was debited at SHOP Ref miss-${index}`,
        }
      : fixture);
  const missedRecurringReport = runMarketBenchmark('GB', missedRecurring);
  ok('recurring alerts need recall as well as precision',
    missedRecurringReport.blockers.includes('recurring-alert-recall') &&
      missedRecurringReport.blockers.includes('family-recall:recurring-payment'),
    JSON.stringify({ blockers: missedRecurringReport.blockers,
      recall: missedRecurringReport.metrics.recurringAlertRecall }));

  const contaminated = perfectReal.map((fixture) => ({ ...fixture }));
  contaminated.push({
    ...contaminated[0], id: 'authoring-copy', split: 'authoring',
  });
  ok('a template cannot appear in both authoring and held-out benchmark splits',
    runMarketBenchmark('GB', contaminated).blockers.includes('template-split-leakage') &&
      runMarketBenchmark('GB', contaminated).blockers.includes('source-split-leakage'));

  const duplicated = [...perfectReal, { ...perfectReal[0] }];
  const duplicateReport = runMarketBenchmark('GB', duplicated);
  ok('duplicate ids and evidence cannot pad benchmark counts',
    duplicateReport.blockers.includes('duplicate-fixture-id') &&
      duplicateReport.blockers.includes('duplicate-fixture-source') &&
      duplicateReport.heldOutRealFixtureCount === perfectReal.length);

  const badReal = perfectReal.map((fixture) => ({
    ...fixture, source: `Private bank notice GBP 10.00 marker-never-echo-this ${fixture.id}`,
  }));
  const syntheticPadding = Array.from({ length: 200 }, (_, index) => ({
    ...perfectReal[0], id: `padding-${index}`, institution: 'synthetic',
    templateVersion: `synthetic-${index}`, split: 'authoring', provenance: 'synthetic',
  }));
  const badReport = runMarketBenchmark('GB', [...badReal, ...syntheticPadding]);
  ok('synthetic fixtures cannot dilute failures in the held-out real benchmark',
    badReport.blockers.includes('posted-recall') && badReport.metrics.postedRecall.ratio === 0);
  ok('auditable reports identify failed fixtures without echoing financial source text',
    badReport.failures.length > 0 &&
    !JSON.stringify(badReport).includes('marker-never-echo-this') &&
    !JSON.stringify(badReport).includes('real-'));
}


// Worldwide completion vocabulary (universal reader only). The shipped market
// readers keep their exact behaviour; `world: true` adds predicate-form verbs
// with Unicode-aware boundaries, and every verb family has negative controls.
{
  const world = (text, market = 'US') => inspectMarketAlert(text, market, { world: true });
  const base = (text, market = 'US') => inspectMarketAlert(text, market);
  ok('world vocabulary is off for the shipped market readers',
    base("You've sent £45.00 to J SMITH").direction !== 'debit' && base('Pagaste $ 6.430 en PEDIDOSYA').status !== 'posted');
  for (const [text, family, direction] of [
    ["You've sent £45.00 to J SMITH from your account ending 1234", 'transfer', 'debit'],
    ['Pagaste $ 6.430 en PEDIDOSYA con tu tarjeta', 'purchase', 'debit'],
    ['Recibiste S/ 75.50 de ROSA HUAMAN por Plin', 'transfer', 'credit'],
    ['Retiro de efectivo por S/ 400.00 en cajero BBVA con tu tarjeta *2290', 'cash-withdrawal', 'debit'],
    ['Giro en cajero automatico por $60.000 con tu Tarjeta de Debito', 'cash-withdrawal', 'debit'],
    ['Saque de R$ 400,00 realizado com o cartao final 2201', 'cash-withdrawal', 'debit'],
    ['Você pagou R$ 89,90 para Centauro usando seu saldo no Mercado Pago', 'purchase', 'debit'],
    ['Transferência recebida Você recebeu uma transferência de R$ 250,00 de Mariana', 'transfer', 'credit'],
    ['Kamu udah bayar Rp28.000 ke Warung Bu Sri pakai GoPay', 'purchase', 'debit'],
    ['Kamu menerima Rp 150.000 dari ANDI PRATAMA ke OVO Cash', 'transfer', 'credit'],
    ['Umetuma Tsh25,000.00 kwa ASHA JUMA', 'transfer', 'debit'],
    ["Garanti kartınızla 245,50 TL tutarında alışveriş yapılmıştır", 'purchase', 'debit'],
    ['山田 太郎さんから1,500円を受け取りました', 'transfer', 'credit'],
  ]) {
    ok(`world reading: ${text.slice(0, 44)} -> ${family}/${direction}`, (() => {
      const review = world(text);
      return review.status === 'posted' && review.family === family && review.direction === direction;
    })(), JSON.stringify(world(text), ['status', 'family', 'direction']));
  }
  for (const text of [
    'Pagaste $ 6.430 en PEDIDOSYA, pago rechazado',
    'Pagaste $ 6.430 en PEDIDOSYA: pendiente de confirmación',
    'Recibiste S/ 75.50: solicitud de pago pendiente',
    'Retiro de efectivo por S/ 400.00 no se pudo completar',
    'Saque de R$ 400,00 nao foi possivel',
    'Você pagou R$ 89,90 mas o pagamento falhou',
    'Kamu udah bayar Rp28.000 tetapi gagal',
    'Transfer masuk Rp 150.000 akan didebet pada 20/10/2026',
    'Umetuma Tsh25,000.00 imeshindwa',
    'Garanti kartınızla 245,50 TL tutarında alışveriş yapılamadı',
    "You've sent £45.00 to J SMITH but the payment was returned",
    'If you sent £45.00 to J SMITH, tap here',
  ]) {
    ok(`world negative control stays unposted: ${text.slice(0, 44)}`, world(text).status !== 'posted',
      JSON.stringify(world(text), ['status', 'family', 'direction']));
  }
}


// Subject swaps must never invert direction: a posted reading may be unresolved
// but is never the opposite of what the text says happened to the reader.
{
  const PACKS = ['US', 'GB', 'FR', 'DE', 'ES', 'IT', 'NL', 'IN', 'QA', 'KW', 'BH', 'OM', 'EG', 'JO'];
  const read = (text) => {
    const reviews = PACKS.map((market) => inspectMarketAlert(text, market, { world: true }));
    const directions = [...new Set(reviews.map((r) => r.direction).filter((d) => d === 'debit' || d === 'credit'))];
    return { posted: reviews.every((r) => r.status === 'posted'), direction: directions.length === 1 ? directions[0] : 'unknown' };
  };
  for (const [text, expected] of [
    ['MARIA enviou R$ 50,00 para você', 'credit'], ['MARIA pagou R$ 50,00 para você', 'credit'],
    ['JOAO recebeu R$ 50,00 de você', 'debit'], ['Você enviou R$ 50,00 para MARIA', 'debit'],
    ['Você recebeu R$ 50,00 de MARIA', 'credit'], ['JUAN te envió $50.00 por SPEI', 'credit'],
    ['Enviaste $50.00 a JUAN', 'debit'], ['JUAN recibió $50.00 de ti', 'debit'],
    ['Se abonó $50.00 a la cuenta de JUAN', 'debit'], ['Se abonaron $50.00 a tu cuenta', 'credit'],
    ['Hesabınıza 500,00 TL gönderilmiştir', 'credit'], ['Hesabınızdan 500,00 TL gönderilmiştir', 'debit'],
    ['Rp 50.000 telah ditransfer ke rekening Anda', 'credit'], ['Rp 50.000 berhasil ditransfer ke BUDI', 'debit'],
    ['You sent £50.00 to JOHN', 'debit'], ['JOHN sent you £50.00', 'credit'],
    ['JOHN received £50.00 from you', 'debit'], ['£50.00 has been transferred from your account to JOHN', 'debit'],
    ['£50.00 has been transferred to your account from JOHN', 'credit'], ['umetuma TZS 50,000 kwa ASHA', 'debit'],
    ['umepokea TZS 50,000 kutoka kwa ASHA', 'credit'], ['山田さんから500円を受け取りました', 'credit'],
    ['山田さんに500円を送金しました', 'debit'], ['收入500.00元', 'credit'], ['支出500.00元', 'debit'],
  ]) {
    const got = read(text);
    ok(`direction is never inverted: ${text}`, !got.posted || got.direction === expected || got.direction === 'unknown',
      JSON.stringify(got));
  }
}

// European, Turkish, Russian, Greek, Polish, Arabic-wallet and minimal-wallet
// grammar (feat/1.0.2-parser-languages). Each completed shape is paired with
// the decline, pending, question, request and future forms that must never
// post, and every posting is checked end to end through the launch session.
{
  const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
  const { createLaunchAlertSession } = require('./build/launch-alert-parser.js');
  const markets = require('./build/markets.js');
  const country = require('./build/country.js');
  const OBSERVED = new Date(2026, 9, 12, 12, 0, 0).getTime();
  const capture = (body, sender, cc, ledger) => {
    markets.setActiveMarket('ZZ');
    markets.setLedgerCurrency(ledger, ledger === 'KWD' || ledger === 'BHD' ? 3 : 2);
    country.setActiveCountry(cc);
    try {
      const s = createLaunchAlertSession({ overrides: {}, regionHint: cc, pinnedCurrency: ledger, fxLookup: () => null,
        activeMarket: 'ZZ', bestEffort: { enabled: true, country: cc } });
      return s.parseUnproven(body, sender, s.inspect(body, sender), OBSERVED);
    } finally {
      markets.setLedgerCurrency(null); country.setActiveCountry(null); markets.setActiveMarket('AE');
    }
  };
  const posts = [
    ['DE', 'EUR', 'N26', 'Du hast 12,49 € bei REWE bezahlt.', 'expense', 1249],
    ['DE', 'EUR', 'N26', 'Du hast 450,00 € von Max Mustermann erhalten.', 'income', 45000],
    ['DE', 'EUR', 'ING', 'Lastschrift: -59,99 € an Vodafone GmbH wurde von Ihrem Girokonto abgebucht.', 'expense', 5999],
    ['DE', 'EUR', 'DKB', 'Zahlungseingang: 3.215,40 EUR von ACME GMBH, Verwendungszweck: Gehalt Oktober 2026', 'income', 321540],
    ['FR', 'EUR', 'SG', 'SG : Paiement CB de 23,40 EUR le 10/10/26 chez CARREFOUR MARKET avec la carte ****4821.', 'expense', 2340],
    ['FR', 'EUR', 'Boursorama', 'Nouvelle opération : -8,90 € NETFLIX.COM', 'expense', 890],
    ['ES', 'EUR', 'BBVA', 'Compra con tarjeta *4821 de 34,15 € en MERCADONA aceptada.', 'expense', 3415],
    ['ES', 'EUR', 'Santander', 'Santander: Abono de nómina de 1.985,30 EUR en tu cuenta ***4821.', 'income', 198530],
    ['IT', 'EUR', 'Intesa Sanpaolo', 'Pagamento di 27,80 EUR con carta *4821 presso ESSELUNGA il 10/10/2026 alle 18:22.', 'expense', 2780],
    ['NL', 'EUR', 'ING', 'Betaling van € 18,45 aan Albert Heijn 1234 is gelukt.', 'expense', 1845],
    ['NL', 'EUR', 'Tikkie', 'Sanne heeft je Tikkie van € 12,50 betaald!', 'income', 1250],
    ['TR', 'TRY', 'GARANTI BBVA', '4821 ile biten kartinizla 10.10.2026 tarihinde MIGROS isyerinden 245,50 TL tutarinda islem yapilmistir.', 'expense', 24550],
    ['TR', 'TRY', 'ZIRAATBANK', "09.10.2026 14:12 tarihinde ATM'den 2.000,00 TL para cekilmistir. Kart: ****4821", 'expense', 200000],
    ['PL', 'PLN', 'mBank', 'Otrzymałeś przelew BLIK na telefon: 100,00 PLN od ANNA NOWAK.', 'income', 10000],
    ['KZ', 'KZT', 'Kaspi', 'Перевод 15 000 ₸ от Айгерим С. зачислен на Kaspi Gold', 'income', 1500000],
    ['GR', 'EUR', 'NBG', 'Αγορά 32,50 EUR με κάρτα ****4821 στο AB VASILOPOULOS στις 10/10/2026.', 'expense', 3250],
    ['EG', 'EGP', 'InstaPay', 'تم تحويل 600 جنيه إلى ahmed.samir@instapay بنجاح. رقم المرجع 2026101012345', 'expense', 60000],
    ['IN', 'INR', 'AD-SBIINB', 'आपके खाते XX4821 से रु.750.00 डेबिट किए गए हैं दिनांक 10-10-26 को।', 'expense', 75000],
    ['GB', 'GBP', 'Monzo', '£4.35 at Pret A Manger\n☕ Coffee', 'expense', 435],
    ['GB', 'GBP', 'Revolut', 'Refund from Amazon\n+£19.99', 'income', 1999],
    ['US', 'USD', '24273', 'Chase: A $54.12 debit card transaction to WHOLE FOODS MARKET on 10/09/2026 exceeded your $0.00 set alert. Card ending 4821.', 'expense', 5412],
  ];
  for (const [cc, ledger, sender, body, type, minor] of posts) {
    const parsed = capture(body, sender, cc, ledger);
    ok(`${cc} completed alert posts with exact money and direction: ${body.slice(0, 48)}`,
      parsed?.kind === 'transaction' && parsed.type === type && parsed.amountFils === minor && parsed.currency === ledger &&
        !!parsed.bestEffort, JSON.stringify(parsed && { type: parsed.type, amount: parsed.amountFils, currency: parsed.currency }));
  }
  const never = [
    ['DE', 'EUR', 'N26', 'Du hast einen Gutschein über 20,00 € erhalten! Jetzt einlösen.'],
    ['DE', 'EUR', 'N26', 'Hast du 12,49 € bei REWE bezahlt? Wenn nicht, sperre deine Karte.'],
    ['DE', 'EUR', 'DKB', 'Kartenzahlung 23,45 EUR bei EDEKA abgelehnt: Limit erreicht.'],
    ['DE', 'EUR', 'DKB', 'Bargeldauszahlung bis 200,00 EUR am Geldautomaten ist mit deiner Karte möglich.'],
    ['DE', 'EUR', 'ING', 'Lastschrift: -59,99 € an Vodafone GmbH wurde zurückgegeben.'],
    ['FR', 'EUR', 'SG', 'Paiement CB de 23,40 EUR chez CARREFOUR en attente de validation.'],
    ['FR', 'EUR', 'Boursorama', 'Nouvelle opération : -8,90 € NETFLIX.COM a été annulée.'],
    ['ES', 'EUR', 'BBVA', 'Compra con tarjeta *4821 de 34,15 € en MERCADONA denegada.'],
    ['ES', 'EUR', 'Santander', 'Abono de nómina de 1.985,30 EUR previsto para el 30/10.'],
    ['IT', 'EUR', 'Satispay', 'Hai pagato 3,20 € a Bar Centrale? Se non sei stato tu contattaci.'],
    ['IT', 'EUR', 'Intesa', 'Accredito di 300,00 € previsto per domani.'],
    ['NL', 'EUR', 'bunq', 'Je hebt € 10,00 bonus ontvangen! Nodig een vriend uit.'],
    ['NL', 'EUR', 'Tikkie', 'Daan stuurt je een Tikkie van € 7,00 voor pizza. Betaal via de link.'],
    ['PL', 'PLN', 'PKO BP', 'Płatność kartą 4821 na kwotę 54,20 PLN w BIEDRONKA nie została zrealizowana.'],
    ['PL', 'PLN', 'mBank', 'mBank: Kod do potwierdzenia płatności 249,00 PLN w ALLEGRO: 33018822. Nie podawaj go nikomu.'],
    ['TR', 'TRY', 'GARANTI BBVA', 'TRENDYOL isyerinde 899,90 TL tutarli islem icin dogrulama kodunuz: 552019.'],
    ['TR', 'TRY', 'Akbank', 'Maaşınız 30.10.2026 tarihinde hesabınıza yatırılacaktır: 42.350,00 TL'],
    ['KZ', 'KZT', 'Kaspi', 'Покупка 4 590 ₸ в MAGNUM. Код подтверждения 4821. Никому не сообщайте.'],
    ['KZ', 'KZT', 'Kaspi', 'Покупка 4 590 ₸ в MAGNUM отклонена. Недостаточно средств.'],
    ['GR', 'EUR', 'NBG', 'Αγορά 32,50 EUR με κάρτα ****4821 στο AB VASILOPOULOS απορρίφθηκε.'],
    ['GR', 'EUR', 'NBG', 'Αγορά 32,50 EUR με κάρτα ****4821 στο AB VASILOPOULOS σε εκκρεμότητα.'],
    ['EG', 'EGP', 'InstaPay', 'هل قمت بتحويل 600 جنيه إلى ahmed.samir@instapay بنجاح؟'],
    ['GB', 'GBP', 'Monzo', '£5.00 at Pret A Manger\nYour first coffee is on us'],
    ['GB', 'GBP', 'Monzo', '£5 off at Pret this week with Monzo Perks'],
    ['GB', 'GBP', 'Revolut', 'Refund from Amazon\n+£19.99 pending'],
    ['US', 'USD', '24273', 'Chase: A $54.12 debit card transaction to WHOLE FOODS was declined. It exceeded your $50.00 set alert.'],
    ['PK', 'PKR', '8558', 'Agar aap ne Rs. 1,200 Ahmed Khan ko bhej diye hain to TID check karein.'],
    ['PK', 'PKR', '8558', 'Aap ne Rs. 1,200 Ahmed Khan ko bhej diye. Transaction nakam rahi.'],
    ['DE', 'EUR', 'DKB', 'Kartenzahlung 23,45 EUR bei EDEKA. Bitte in der App freigeben.'],
    ['DE', 'EUR', 'N26', 'Du hast eine Rechnung über 49,99 € von Telekom erhalten.'],
    ['NL', 'EUR', 'ING', 'Je hebt een factuur van € 49,99 ontvangen van KPN.'],
    ['NL', 'EUR', 'Tikkie', 'Je hebt een Tikkie van € 12,50 ontvangen van Sanne.'],
    ['IT', 'EUR', 'Intesa', 'Il prelievo di 250,00 € non è stato effettuato.'],
    ['ES', 'EUR', 'BBVA', 'Compra con tarjeta *1234 de 50,00 € no aceptada en AMAZON.'],
    ['FR', 'EUR', 'SG', 'Paiement CB de 49,00 € chez FNAC non abouti.'],
    ['GR', 'EUR', 'NBG', 'Αγορά 25,00 € με κάρτα ****1234 στο ΣΚΛΑΒΕΝΙΤΗΣ δεν πραγματοποιήθηκε.'],
    ['PL', 'PLN', 'mBank', 'Jeśli otrzymałeś przelew 500,00 PLN od nieznajomego, zgłoś to bankowi.'],
    ['KZ', 'KZT', 'Kaspi', 'Перевод 15 000 ₸ от Айгерим С. не зачислен'],
    ['KZ', 'KZT', 'Kaspi', 'Напоминание: оплата 500 ₸ за интернет завтра'],
    ['KZ', 'KZT', 'Kaspi', 'Счёт выставлен:\nОплата 1 200 ₸ до 15.11'],
    ['GB', 'GBP', 'Monzo', '£300.00 at risk\nBudget alert'],
    ['GB', 'GBP', 'Monzo', '$5.00 at Starbucks\nHold'],
  ];
  // The reader's own payment stated with an inverted subject, or money sent to
  // the reader's own number, is never read in the opposite direction.
  for (const [cc, ledger, sender, body, wrong] of [
    ['NL', 'EUR', 'ING', 'Vandaag heeft u € 50,00 betaald bij Albert Heijn.', 'income'],
    ['DE', 'EUR', 'N26', 'Lisa und Tom: Sie haben 20 € an dich gesendet.', 'expense'],
    ['EG', 'EGP', 'VF-Cash', 'تم تحويل مبلغ 500 جنيه من 01012345678 إلى رقمك بنجاح', 'expense'],
    ['EG', 'EGP', 'VF-Cash', 'تم تحويل مبلغ 500 جنيه لرقمك من 01012345678 بنجاح', 'expense'],
    ['EG', 'EGP', 'VF-Cash', 'تم تحويل 500 جنيه إلى رصيد محفظتك بنجاح', 'expense'],
  ]) {
    const parsed = capture(body, sender, cc, ledger);
    ok(`${cc} direction is never inverted: ${body.slice(0, 48)}`, parsed?.type !== wrong, JSON.stringify(parsed?.type));
  }
  for (const [cc, ledger, sender, body] of never) {
    ok(`${cc} non-completed alert never posts: ${body.slice(0, 48)}`, capture(body, sender, cc, ledger) === null);
  }
  // A threshold is never the amount, and a printed sign keeps its exact value.
  const chase = inspectUniversalBankEvent('Chase: A $54.12 debit card transaction to WHOLE FOODS MARKET on 10/09/2026 exceeded your $0.00 set alert.');
  ok('an exceeded alert threshold is not a competing principal',
    chase.observations.filter((row) => row.role === 'transaction').length === 1 &&
      chase.observations.some((row) => row.field.issues.includes('aggregate-money-field')), JSON.stringify(chase.observations));
  const signed = inspectUniversalBankEvent('Lastschrift: -59,99 € an Vodafone GmbH wurde von Ihrem Girokonto abgebucht.');
  ok('a signed debit keeps its signed amount and reads as a debit',
    signed.amount.value?.minorUnits === '-5999' && signed.direction === 'debit', JSON.stringify(signed.amount));
  const contradicted = inspectUniversalBankEvent('Gutschrift: -59,99 € von Vodafone GmbH');
  ok('a minus sign against credit wording leaves the direction to the person',
    contradicted.direction !== 'credit', contradicted.direction);
  // Tails in other languages, and short-year or yearless dates read against the message day.
  for (const [text, last4] of [
    ['Achat de 23,75 $ chez METRO avec votre carte se terminant par 4821.', '4821'],
    ['Retiro en cajero por $1,000.00 MXN con tarjeta terminacion 4821 el 09/10/2026.', '4821'],
    ['A purchase of $42.18 was made at LOBLAWS on your RBC Visa ending in 4821.', '4821'],
    ['Zahlung mit Karte endet auf 4821 über 12,00 EUR', '4821'],
    ['4821 ile biten kartinizla 245,50 TL harcama yapilmistir.', '4821'],
  ]) {
    const event = inspectUniversalBankEvent(text);
    ok(`card tail in its own language: ${text.slice(0, 40)}`, event.instrument.value?.last4 === last4, JSON.stringify(event.instrument));
  }
  for (const [text, order, day, want] of [
    ['Paiement CB de 23,40 EUR le 10/10/26 chez CARREFOUR', 'DMY', '2026-10-12', '2026-10-10'],
    ['retrait DAB de 60,00 EUR le 09/10 avec votre carte', 'DMY', '2026-10-12', '2026-10-09'],
    ['a transaction of SGD 18.40 was made on 10 OCT 14:22 at GRAB', 'DMY', '2026-10-12', '2026-10-10'],
    ['retrait DAB de 60,00 EUR le 31/12 avec votre carte', 'DMY', '2027-01-02', '2026-12-31'],
    ['Paiement CB de 23,40 EUR le 10/10/14 chez CARREFOUR', 'DMY', '2026-10-12', null],
    ['Paiement CB de 23,40 EUR le 10/10/26 chez CARREFOUR', 'DMY', undefined, null],
  ]) {
    const event = inspectUniversalBankEvent(text, { dateOrder: order, ...(day ? { referenceDay: day } : {}) });
    ok(`short-year date against ${day ?? 'no message day'}: ${text.slice(0, 40)}`,
      event.transactionDate.value === want, JSON.stringify(event.transactionDate));
  }
  const ahead = inspectUniversalBankEvent('Abono de nómina de 1.985,30 EUR el 30/10', { dateOrder: 'DMY', referenceDay: '2026-10-12' });
  ok('a yearless date a few weeks ahead stays in the future (never last year)',
    ahead.transactionDate.value === null || ahead.transactionDate.value === '2026-10-30', JSON.stringify(ahead.transactionDate));
  for (const [text, merchant] of [
    ['Compra con tarjeta *4821 de 34,15 € en MERCADONA aceptada.', 'MERCADONA'],
    ['A withdrawal of $200.00 was made from your account ending 4821 at a TD ATM on Oct 9.', 'TD ATM'],
    ['Achat de 23,75 $ chez METRO PLUS effectué avec votre carte se terminant par 4821.', 'METRO PLUS'],
    ['Sie haben eine Zahlung über 34,90 € an Zalando SE gesendet.', 'Zalando SE'],
  ]) {
    const event = inspectUniversalBankEvent(text);
    ok(`merchant is trimmed of status words: ${merchant}`, event.merchant.value === merchant, event.merchant.value);
  }
}

// Booked headings (feat/1.0.2-autoadd): the ledger noun a bank prints first,
// closed in the same clause by the reader's own card or account. The language
// packs alone keep them as Review evidence, pre-filled. The worldwide reader
// (world-alert-reader.ts) adds one, with the "check" marker, when it finds the
// same money, the same side and the reader's own card or account beside it.
// Every one beside the decline, future, request, code and advert twins.
{
  const { createLaunchAlertSession } = require('./build/launch-alert-parser.js');
  const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
  const markets = require('./build/markets.js');
  const country = require('./build/country.js');
  const OBSERVED = new Date(2026, 9, 12, 12, 0, 0).getTime();
  const capture = (body, sender, cc, ledger) => {
    markets.setActiveMarket('ZZ');
    markets.setLedgerCurrency(ledger, 2);
    country.setActiveCountry(cc);
    try {
      const s = createLaunchAlertSession({ overrides: {}, regionHint: cc, pinnedCurrency: ledger, fxLookup: () => null,
        activeMarket: 'ZZ', bestEffort: { enabled: true, country: cc } });
      return s.parseUnproven(body, sender, s.inspect(body, sender), OBSERVED);
    } finally {
      markets.setLedgerCurrency(null); country.setActiveCountry(null); markets.setActiveMarket('AE');
    }
  };
  for (const [cc, ledger, sender, body, type, minor] of [
    ['ES', 'EUR', 'Sabadell', 'Sabadell: Compra de 18,35 EUR en MERCADONA con tu tarjeta ****1187.', 'expense', 1835],
    ['ES', 'EUR', 'Bankinter', 'Cargo de 54,20 EUR en tu cuenta ***7781: IBERDROLA CLIENTES.', 'expense', 5420],
    ['ES', 'EUR', 'Abanca', 'Ingreso de 1.250,00 EUR en tu cuenta ***7781 de CONSTRUCCIONES PEREZ SL.', 'income', 125000],
    ['PT', 'EUR', 'Santander PT', 'Levantamento de 60,00 EUR com o cartao 4471 no Multibanco.', 'expense', 6000],
    ['IT', 'EUR', 'BPER', 'Acquisto di 32,80 EUR presso ESSELUNGA MILANO con carta *7740.', 'expense', 3280],
    ['FR', 'EUR', 'Credit Mutuel', 'Prélèvement de 32,99 EUR SFR sur votre compte ***1145.', 'expense', 3299],
    ['DE', 'EUR', 'Commerzbank', 'Commerzbank: Kartenumsatz 19,95 EUR bei EDEKA HAMBURG mit Karte ****3318.', 'expense', 1995],
    ['NL', 'EUR', 'SNS', 'Betaling van € 14,25 aan ALBERT HEIJN 1234 met pas ****9902.', 'expense', 1425],
    ['NL', 'EUR', 'Triodos', 'Bijschrijving van € 640,00 op rekening ***4410 van GEMEENTE UTRECHT.', 'income', 64000],
    ['PL', 'PLN', 'Millennium', 'Uznanie rachunku ***7720 kwota 2 400,00 PLN od FIRMA XYZ.', 'income', 240000],
    ['GR', 'EUR', 'Attica', 'Πίστωση λογαριασμού ***3302 με 950,00 EUR από ΕΤΑΙΡΕΙΑ ΑΕ.', 'income', 95000],
    // Direction: an initial in the payer's name and an income noun "paid into" an account are money in.
    ['US', 'USD', 'Venmo', 'Sam K. paid you $12.00', 'income', 1200],
    ['ZA', 'ZAR', 'Capitec', 'Capitec: Salary R9,100.00 paid into acc ...4410.', 'income', 910000],
    ['ZA', 'ZAR', 'Capitec', 'You paid R500.00 into acc ...1234 for JOHN', 'expense', 50000],
    ['ZA', 'ZAR', 'FNB', 'Wages R2,450.00 paid into acc ***2291', 'income', 245000],
    // The reader's own masked card after "da"/"от" is where the payment came from, not a payer.
    ['IT', 'EUR', 'Intesa', 'Pagamento di 45,60 EUR da carta ***1234 presso ENEL sul conto ENEL ***9912.', 'expense', 4560],
    ['KZ', 'KZT', 'Kaspi', 'Оплата 4500 ₸ от карты ***1234 на счёт ЖКХ ***9912.', 'expense', 450000],
    // A transaction reference is not a code challenge.
    ['ES', 'EUR', 'BBVA', 'Compra con tarjeta *4821 de 34,15 € en MERCADONA aceptada. Código de operación 12345678.', 'expense', 3415],
    ['IT', 'EUR', 'Intesa', 'Pagamento di 27,80 EUR con carta *4821 presso ESSELUNGA il 10/10/2026. Codice operazione 123456.', 'expense', 2780],
    ['US', 'USD', 'Chase', 'A $54.12 purchase was made at AMAZON on card ending 4821. Your available credit limit is $2,945.88.', 'expense', 5412],
  ]) {
    const parsed = capture(body, sender, cc, ledger);
    const event = inspectUniversalBankEvent(body, { sender, dateOrder: 'DMY' });
    if (event.issues.includes('booked-heading-only')) {
      // The pack's draft carries the exact money and the side; what is added
      // says the same and is marked as read by the worldwide reader.
      ok(`${cc} booked heading is added by the worldwide reader, marked for checking: ${body.slice(0, 48)}`,
        parsed?.type === type && parsed.amountFils === minor && parsed.currency === ledger && parsed.bestEffort?.format.startsWith('world:') &&
          event.amount.value?.minorUnits === String(minor) && event.amount.value?.currency === ledger &&
          event.direction === (type === 'income' ? 'credit' : 'debit'),
        JSON.stringify({ parsed: parsed && parsed.amountFils, amount: event.amount.value, direction: event.direction }));
    } else {
      ok(`${cc} completed alert posts with exact money and direction: ${body.slice(0, 48)}`,
        parsed?.kind === 'transaction' && parsed.type === type && parsed.amountFils === minor && parsed.currency === ledger &&
          !!parsed.bestEffort, JSON.stringify(parsed && { type: parsed.type, amount: parsed.amountFils, currency: parsed.currency }));
    }
  }
  for (const [cc, ledger, sender, body] of [
    ['ES', 'EUR', 'Sabadell', 'Compra de 18,35 EUR en MERCADONA con tarjeta ****1187 denegada por saldo insuficiente.'],
    ['ES', 'EUR', 'Bankinter', 'Cargo de 54,20 EUR previsto en tu cuenta ***7781 el 15/10.'],
    ['ES', 'EUR', 'Abanca', 'Haz un ingreso de 1.000 EUR en tu cuenta y llévate 50 EUR de regalo.'],
    ['ES', 'EUR', 'Kutxabank', 'Código 482913 para confirmar el pago de 9,99 EUR en SPOTIFY con la tarjeta *4402.'],
    ['ES', 'EUR', 'Sabadell', 'Compra de 18,35 EUR en MERCADONA.'],
    // A payee name alone never closes a heading: it waits in Review.
    ['DE', 'EUR', 'Revolut', 'Zahlung von 3,10 € an BAECKEREI'],
    ['DE', 'EUR', 'ING', 'Lastschrift über 34,99 EUR an Telekom geplatzt.'],
    ['NL', 'EUR', 'ING', 'Betaling van € 14,25 aan uw rekening ***4821 door Jan.'],
    ['DE', 'EUR', '', 'Gutschrift 100,00 EUR. Auftraggeber: Max Mustermann. Konto ***1234.'],
    ['ES', 'EUR', '', 'Ingreso de 200,00 EUR de JUAN PEREZ. Cuenta ***1234.'],
    ['MX', 'MXN', 'Banorte', 'Promoción: compra a meses sin intereses con tu tarjeta desde MXN 250.00'],
    ['FR', 'EUR', 'LCL', 'Achat de 42,35 € chez METRO PLUS aujourd’hui seulement, profitez de nos offres'],
    ['FR', 'EUR', 'Credit Mutuel', 'Prélèvement de 32,99 EUR prévu le 20/10 sur votre compte ***1145.'],
    ['DE', 'EUR', 'Volksbank', 'Zahlung von 7,80 EUR an DB VERTRIEB mit Karte *6611 abgelehnt.'],
    ['DE', 'EUR', 'DKB', 'Kartenzahlung angefragt: EUR 12,50 bei CAFE BLAU.'],
    ['IT', 'EUR', 'Fineco', 'Pagamento di EUR 12,00 presso TRENITALIA con carta ****1203 in attesa di conferma.'],
    ['IT', 'EUR', 'Intesa', 'Pagamento con carta richiesto: EUR 12,50 presso CAFFE BLU.'],
    ['NL', 'EUR', 'ASN', 'Afschrijving van € 21,00 door ENECO wordt verwacht op 25-10.'],
    ['NL', 'EUR', 'SNS', 'Betaling van € 14,25 aan ALBERT HEIJN met pas ****9902 is mislukt.'],
    ['PL', 'PLN', 'Pekao', 'Platnosc karta ****5530 na kwote 48,20 PLN w BIEDRONKA odrzucona.'],
    ['GR', 'EUR', 'Piraeus', 'Αγορά με κάρτα *4471 ποσού 25,60 EUR απορρίφθηκε.'],
    // Returned, refused, scheduled, in-process, code, click and instalment twins (independent review).
    ['DE', 'EUR', 'ING', 'Lastschrift über 34,99 EUR von Telekom zurückgebucht.'],
    ['DE', 'EUR', 'ING', 'Lastschrift über 34,99 EUR an Telekom angekündigt für den 15.10.'],
    ['DE', 'EUR', 'ING', 'Zahlung von 7,80 EUR an Max Mustermann zurückgewiesen.'],
    ['DE', 'EUR', 'ING', 'Zahlung von 7,80 EUR an Max Mustermann in Bearbeitung.'],
    ['DE', 'EUR', 'ING', 'Zahlung 20,00 € an Max Mustermann. Ihre TAN: 482913'],
    ['DE', 'EUR', 'ING', 'Zahlung von 20,00 € an dich von Max Mustermann.'],
    ['DE', 'EUR', 'ING', 'Zahlung 20,00 € an Ihr Konto ***4821 von Max Mustermann.'],
    ['NL', 'EUR', 'ING', 'Betaling van € 14,25 aan jou door Jan.'],
    ['NL', 'EUR', 'ING', 'Incasso van € 45,00 door ZIGGO gestorneerd.'],
    ['NL', 'EUR', 'ING', 'Betaling van € 14,25 aan Jan - klik hier om te betalen.'],
    ['NL', 'EUR', 'ING', 'Er wordt € 1.980,00 bijgeschreven op je rekening.'],
    ['FR', 'EUR', 'SG', 'Prélèvement de 32,99 EUR par FREE MOBILE rejeté pour solde insuffisant.'],
    ['IT', 'EUR', 'Intesa', 'Addebito di 22,00 EUR presso ESSELUNGA stornato.'],
    ['IT', 'EUR', 'Intesa', 'Accredito di 45,00 EUR da MARIO ROSSI in lavorazione.'],
    ['ES', 'EUR', 'BBVA', 'Ingreso de 200,00 EUR de JUAN PEREZ en trámite.'],
    ['ES', 'EUR', 'BBVA', 'Ingreso de 200,00 EUR de JUAN PEREZ. Confírmalo con el código 482913.'],
    ['ES', 'EUR', 'BBVA', 'Compra con tarjeta *4821: paga 18,35 EUR en 3 plazos sin intereses.'],
    ['PL', 'PLN', 'mBank', 'Obciążenie rachunku ***4821 kwota 100,00 PLN w BIEDRONKA zwrócone.'],
    ['PL', 'PLN', '', 'Uznanie rachunku 100,00 PLN od JAN KOWALSKI.'],
    ['PL', 'PLN', '', 'Uznanie rachunku 100,00 PLN z rachunku ***1234.'],
    ['DE', 'EUR', '', 'Geldeingang 100,00 EUR von Max Mustermann, Konto ***1234.'],
    // The main event is the first sentence with a money figure, not a reference or a card tail.
    ['IE', 'EUR', 'AIB', 'AIB Ref 4821.\nSpread the cost of your €1,450.00 purchase at HARVEY NORMAN over 12 months.'],
    // The employer's side of payroll, and a verification code beside a booking.
    ['US', 'USD', 'Gusto', 'Payroll deposit of $1,875.00 sent to 12 employees.'],
    ['US', 'USD', 'Chase', 'Payroll deposit of $1,875.00 to JOHN SMITH completed.'],
    ['ZA', 'ZAR', 'FNB', 'Wages R2,450.00 paid into acc ***2291 - Ref: Domestic worker Oct'],
    ['ZA', 'ZAR', 'FNB', 'Salary R18,450.00 paid into acc ***2291 (THABO M.)'],
    ['DE', 'EUR', 'DKB', 'Kartenzahlung 45,00 EUR bei AMAZON mit Karte ****1187. Ihre mobileTAN lautet 482913.'],
    // Senderless credits wait in Review.
    ['IT', 'EUR', '', 'Accredito di 45,00 EUR sul conto ***3317 da MARCO ROSSI.'],
    ['DE', 'EUR', '', 'Geldeingang von 220,00 EUR auf Konto ***9031 von KLAUS WEBER.'],
    ['IT', 'EUR', '', 'Accredito di 45,00 EUR da MARCO ROSSI.'],
    ['NL', 'EUR', '', 'Bijschrijving van € 640,00 van GEMEENTE UTRECHT.'],
  ]) {
    const parsed = capture(body, sender, cc, ledger);
    ok(`${cc} booked-heading twin never posts: ${body.slice(0, 56)}`, parsed === null, JSON.stringify(parsed && { type: parsed.type, amount: parsed.amountFils }));
  }
  // Worded from the other side: a payment to the reader is money in, what somebody received from the reader is money out.
  for (const [cc, ledger, sender, body, type, minor] of [
    ['FR', 'EUR', 'SG', 'Paiement de 32,99 EUR à votre compte ****4821 par Camille.', 'income', 3299],
    ['BR', 'BRL', 'Itau', 'JOAO recebeu R$ 50,00 de você', 'expense', 5000],
    // "wurde erstattet": the shop gave the money back. "erhalten … von", "вам от": money that came in, asked about on its own row.
    ['DE', 'EUR', 'DKB', 'Kartenzahlung 23,45 EUR bei ZALANDO wurde erstattet', 'income', 2345],
    ['DE', 'EUR', 'Postbank', 'Zahlung erhalten: 64,00 EUR von KLAUS WEBER.', 'income', 6400],
    ['KZ', 'KZT', 'Kaspi', 'Перевод 500 ₸ вам от Ивана И. выполнен.', 'income', 50000],
  ]) {
    const parsed = capture(body, sender, cc, ledger);
    ok(`${cc} is read from the reader's own side: ${body.slice(0, 48)}`, parsed?.type === type && parsed.amountFils === minor && !!parsed.bestEffort,
      JSON.stringify(parsed && { type: parsed.type, amount: parsed.amountFils }));
  }
}

console.log(`\nalert-market-packs: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
