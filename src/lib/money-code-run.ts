/** Isolate the whole Arabic amount/code pair so surrounding RTL prose cannot split its order. */
export function moneyCodeRun(amount: string, code: string, language: string): string {
  return language === 'ar' ? `\u2066${amount}\u00a0${code}\u2069` : `${code} ${amount}`;
}

/**
 * On screen a sign leads the whole amount: "+AED 7,993.64", never "AED +7,993.64".
 * In an Arabic run the number comes first, so the sign goes inside the isolate:
 * left outside, a right-to-left line draws it on the far side of the pair.
 */
export function leadWithSign(sign: string, money: string): string {
  return money.startsWith('\u2066') ? `\u2066${sign}${money.slice(1)}` : `${sign}${money}`;
}
