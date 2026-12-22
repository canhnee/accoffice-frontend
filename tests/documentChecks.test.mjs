import assert from "node:assert/strict";
import test from "node:test";
import { invoiceChecks } from "../src/features/ai/documentChecks.ts";

test("checks total and explicitly selected VAT rate independently", () => {
  assert.deepEqual(
    invoiceChecks({ subtotal: "1.000", vatAmount: "80", totalAmount: "1,080" }, 8),
    [
      "Tổng thanh toán khớp (chênh lệch +0 VND).",
      "VAT khớp mức 8% (chênh lệch +0 VND).",
    ],
  );
});

test("reports signed differences for both checks", () => {
  assert.deepEqual(
    invoiceChecks({ subtotal: "1000", vatAmount: "60", totalAmount: "1050" }, 5),
    [
      "Tổng thanh toán lệch -10 VND.",
      "VAT lệch +10 VND so với mức 5%.",
    ],
  );
});

test("rounds expected VAT half up to whole VND", () => {
  assert.deepEqual(
    invoiceChecks({ subtotal: "10", vatAmount: "1", totalAmount: "11" }, 5)[1],
    "VAT khớp mức 5% (chênh lệch +0 VND).",
  );
});

test("accepts plain and space-grouped whole VND", () => {
  assert.deepEqual(
    invoiceChecks({ subtotal: "1 000 000", vatAmount: "0", totalAmount: "1000000" }, 0),
    [
      "Tổng thanh toán khớp (chênh lệch +0 VND).",
      "VAT khớp mức 0% (chênh lệch +0 VND).",
    ],
  );
});

test("does not treat missing or ambiguous values as zero", () => {
  assert.deepEqual(
    invoiceChecks({ subtotal: "1.25", vatAmount: "", totalAmount: "100" }, null),
    [
      "Tổng thanh toán: không thể đối chiếu (Tạm tính không hợp lệ, VAT thiếu).",
      "VAT: không thể đối chiếu (Tạm tính không hợp lệ, VAT thiếu).",
    ],
  );
});

test("does not infer an unselected rate and rejects unsafe amounts", () => {
  assert.deepEqual(
    invoiceChecks(
      { subtotal: "9007199254740992", vatAmount: "0", totalAmount: "9007199254740992" },
      null,
    ),
    [
      "Tổng thanh toán: không thể đối chiếu (Tạm tính không hợp lệ, Tổng thanh toán không hợp lệ).",
      "VAT: không thể đối chiếu (Tạm tính không hợp lệ).",
    ],
  );
});
