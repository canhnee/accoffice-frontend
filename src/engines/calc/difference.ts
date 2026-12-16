export function money(value: string) {
  return /^[0-9]{1,12}$/.test(value) ? Number(value) : NaN;
}

// Scenario only. Both prices and the portion selected for comparison include VAT.
export function difference(gross: number, list: number, extra: number, vat: number, cit: number) {
  if (![gross, list, extra].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 999_999_999_999)
    || ![vat, cit].every(n => Number.isInteger(n) && n >= 0 && n <= 100)) return null;
  const net = Math.round(gross * 100 / (100 + vat));
  const base = Math.round(extra * 100 / (100 + vat));
  const incomeTax = Math.round(base * cit / 100);
  return { margin: gross - list, net, vatAmount: gross - net, base, incomeTax,
    taxes: gross - net + incomeTax, collection: gross + incomeTax };
}
