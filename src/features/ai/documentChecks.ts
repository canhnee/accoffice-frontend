const MAX_SAFE_INTEGER = BigInt(Number.MAX_SAFE_INTEGER);
const ALLOWED_RATES = new Set([0, 5, 8, 10]);

function parseVnd(value: string | undefined): bigint | null {
  if (value === undefined) return null;

  const input = value.trim();
  const match = /^([+-]?)(.*)$/.exec(input);
  if (!match) return null;

  const sign = match[1];
  const amount = match[2];
  if (!amount) return null;

  let digits: string;
  if (/^\d+$/.test(amount)) {
    digits = amount;
  } else {
    const groups = amount.split(/[., ]/);
    if (
      groups.length < 2 ||
      groups.some((group) => !/^\d+$/.test(group)) ||
      groups.slice(1).some((group) => group.length !== 3) ||
      groups[0].length > 3
    ) {
      return null;
    }

    const separator = amount.match(/[., ]/)?.[0];
    if (!separator || [...amount].some((char) => char !== separator && !/\d/.test(char))) {
      return null;
    }
    digits = groups.join("");
  }

  const parsed = BigInt(digits);
  if (parsed > MAX_SAFE_INTEGER) return null;
  return sign === "-" ? -parsed : parsed;
}

function formatVnd(value: bigint): string {
  const digits = (value < 0n ? -value : value).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return value < 0n ? `-${grouped}` : grouped;
}

function signedVnd(value: bigint): string {
  return `${value >= 0n ? "+" : ""}${formatVnd(value)}`;
}

function invalidValue(fields: Record<string, string>, key: string, label: string): string | null {
  const value = fields[key];
  if (value === undefined || value.trim() === "") return `${label} thiếu`;
  if (parseVnd(value) === null) return `${label} không hợp lệ`;
  return null;
}

export function invoiceChecks(fields: Record<string, string>, rate: number | null): string[] {
  const subtotal = parseVnd(fields.subtotal);
  const vatAmount = parseVnd(fields.vatAmount);
  const totalAmount = parseVnd(fields.totalAmount);

  const totalIssues = [
    invalidValue(fields, "subtotal", "Tạm tính"),
    invalidValue(fields, "vatAmount", "VAT"),
    invalidValue(fields, "totalAmount", "Tổng thanh toán"),
  ].filter((issue): issue is string => issue !== null);

  const totalCheck =
    totalIssues.length > 0
      ? `Tổng thanh toán: không thể đối chiếu (${totalIssues.join(", ")}).`
      : (() => {
          const difference = totalAmount! - subtotal! - vatAmount!;
          return difference === 0n
            ? "Tổng thanh toán khớp (chênh lệch +0 VND)."
            : `Tổng thanh toán lệch ${signedVnd(difference)} VND.`;
        })();

  const vatSubtotalIssue = invalidValue(fields, "subtotal", "Tạm tính");
  const vatAmountIssue = invalidValue(fields, "vatAmount", "VAT");
  let vatCheck: string;

  if (vatSubtotalIssue || vatAmountIssue) {
    vatCheck = `VAT: không thể đối chiếu (${[vatSubtotalIssue, vatAmountIssue]
      .filter((issue): issue is string => issue !== null)
      .join(", ")}).`;
  } else if (rate === null) {
    vatCheck = "VAT: không thể đối chiếu (chưa chọn mức thuế).";
  } else if (!ALLOWED_RATES.has(rate)) {
    vatCheck = "VAT: không thể đối chiếu (mức thuế không hợp lệ).";
  } else {
    const numerator = subtotal! * BigInt(rate);
    const expectedVat = (numerator + (numerator < 0n ? -50n : 50n)) / 100n;
    const difference = vatAmount! - expectedVat;
    vatCheck =
      difference === 0n
        ? `VAT khớp mức ${rate}% (chênh lệch +0 VND).`
        : `VAT lệch ${signedVnd(difference)} VND so với mức ${rate}%.`;
  }

  return [totalCheck, vatCheck];
}
