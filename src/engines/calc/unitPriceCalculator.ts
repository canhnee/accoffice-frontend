const scale = 10_000n;

// All operands are non-negative. Keep decimal quantities exact through both rounding steps.
function roundRatio(numerator: bigint, denominator: bigint) {
  return (numerator + denominator / 2n) / denominator;
}

export function calcUnitPrice(totalText: string, quantityText: string, rate: number) {
  if (!/^\d+$/.test(totalText) || !Number.isSafeInteger(Number(totalText))) {
    return { error: 'Nhập tổng tiền nguyên từ 0 đến 9.007.199.254.740.991 đồng.' } as const;
  }
  if (!/^\d+([.,]\d+)?$/.test(quantityText) || quantityText.length > 64 || !/[1-9]/.test(quantityText)) {
    return { error: 'Nhập số lượng lớn hơn 0, ví dụ 2,5 (tối đa 64 ký tự).' } as const;
  }
  if (!Number.isInteger(rate) || rate < 0 || rate > 100) {
    return { error: 'Thuế suất phải là số nguyên từ 0 đến 100%.' } as const;
  }

  const [whole, fraction = ''] = quantityText.split(/[.,]/);
  const quantity = BigInt(whole + fraction);
  const divisor = 10n ** BigInt(fraction.length);
  const total = BigInt(totalText);
  const preTax = roundRatio(total * 100n, BigInt(100 + rate));
  const vat = total - preTax;

  function unit(amount: bigint) {
    const scaled = roundRatio(amount * scale * divisor, quantity);
    const recomposed = roundRatio(scaled * quantity, divisor * scale);
    return {
      value: (scaled / scale).toLocaleString('vi-VN') + ',' + String(scaled % scale).padStart(4, '0'),
      delta: recomposed - amount,
    };
  }

  return {
    preTax, vat,
    net: unit(preTax),
    gross: unit(total),
    vatDelta: roundRatio(preTax * BigInt(rate), 100n) - vat,
  };
}
