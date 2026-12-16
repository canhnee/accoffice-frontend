export function money(value: string) {
  return /^[0-9]{1,12}$/.test(value) ? Number(value) : NaN;
}

// Công thức đối soát VAT chênh & TNDN: giá thu, giá niêm yết và tiền xuất chênh đều đã gồm VAT.
export function difference(gross: number, list: number, extra: number, vat: number, cit: number) {
  if (![gross, list, extra].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 999_999_999_999)
    || ![vat, cit].every(n => Number.isInteger(n) && n >= 0 && n <= 100)) return null;
  const net = Math.round(gross * 100 / (100 + vat));
  const vatAmount = Math.round(extra * vat / (100 + vat));
  const diffGross = Math.max(0, extra - list);
  const base = Math.round(diffGross * 100 / (100 + vat));
  const incomeTax = Math.round(diffGross * cit / (100 + vat));
  const taxes = vatAmount + incomeTax;
  return {
    margin: gross - list,
    net,
    vatAmount,
    base,
    incomeTax,
    taxes,
    collection: net + taxes,
  };
}
