import { VoucherHeader, VoucherMode } from "../types/voucher";

/**
 * Ước tính nhanh (0ms) số chứng từ tiếp theo (theo tháng cho X1, theo ngày cho N5) từ danh sách đang có.
 */
export function computeOptimisticNextSoCt(
  vouchers: VoucherHeader[],
  mode: VoucherMode,
  targetDate: string,
): string {
  const cleanDate = (targetDate || "").slice(0, 10);
  if (mode === "return") {
    let maxNum = 0;
    let padLen = 3;
    for (const v of vouchers) {
      if (cleanDate && (v.ngay_ct || "").slice(0, 10) !== cleanDate) continue;
      if ((v.ma_ct || "").trim().toUpperCase() !== "N5") continue;
      const raw = (v.so_ct || "").trim().toUpperCase();
      if (!raw) continue;
      const m = /^(\d+)$/.exec(raw);
      if (m) {
        const num = parseInt(m[1], 10);
        if (num > maxNum) {
          maxNum = num;
          padLen = Math.max(3, m[1].length);
        }
      }
    }
    return String(maxNum + 1).padStart(padLen, "0");
  }

  const ym = cleanDate.slice(0, 7);
  let maxNum = 0;
  let bestPrefix = mode === "sales" ? "HD" : "";
  let padLen = 4;

  for (const v of vouchers) {
    if (ym && (v.ngay_ct || "").slice(0, 7) !== ym) continue;
    const raw = (v.so_ct || "").trim().toUpperCase();
    if (!raw) continue;
    if (mode === "sales") {
      const m = /^([A-Z]+)(\d+)$/.exec(raw);
      if (m) {
        const num = parseInt(m[2], 10);
        if (num > maxNum) {
          maxNum = num;
          bestPrefix = m[1];
          padLen = Math.max(4, m[2].length);
        }
      }
    } else {
      const m = /^(.*?)(\d+)$/.exec(raw);
      if (m) {
        const num = parseInt(m[2], 10);
        if (num > maxNum) {
          maxNum = num;
          bestPrefix = m[1];
          padLen = m[2].length;
        }
      }
    }
  }
  if (maxNum > 0 && bestPrefix) {
    return `${bestPrefix}${String(maxNum + 1).padStart(padLen, "0")}`;
  }
  return "";
}
