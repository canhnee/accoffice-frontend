export interface VatResult {
  preTax: number;
  vat: number;
  total: number;
  oneVndWarning: boolean;
}

export function calcForwardVat(preTax: number, ratePercent: number): VatResult {
  const r = ratePercent / 100;
  const vat = Math.round(preTax * r);
  return { preTax, vat, total: preTax + vat, oneVndWarning: false };
}

export function calcReverseVat(total: number, ratePercent: number): VatResult {
  const r = ratePercent / 100;
  const est = Math.round(total / (1 + r));
  for (const offset of [0, -1, 1, -2, 2]) {
    const candidate = est + offset;
    if (candidate >= 0 && candidate + Math.round(candidate * r) === total) {
      return { preTax: candidate, vat: total - candidate, total, oneVndWarning: false };
    }
  }
  return { preTax: est, vat: total - est, total, oneVndWarning: true };
}
