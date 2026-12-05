import { useCallback } from "react";
import { VoucherDetail } from "../../types/voucher";
import {
  getProductByCode,
  initProductIndex,
  searchProducts,
} from "../../lib/productIndex";
import type { PriceLookupResult } from "../DetailGrid";

export function getEditableRowInputs(el: HTMLElement): HTMLInputElement[] {
  const tr = el.closest("tr");
  if (!tr) return [];
  return Array.from(
    tr.querySelectorAll<HTMLInputElement>(
      "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
    ),
  );
}

interface UseDetailGridEnrichParams {
  isWarehouse: boolean;
  isReturn: boolean;
  defaultTt: "C" | "K";
  itemsRef: React.MutableRefObject<VoucherDetail[]>;
  maVtInputRefs: React.MutableRefObject<Record<number, HTMLInputElement | null>>;
  pendingFocusRowRef: React.MutableRefObject<number | null>;
  onChangeItem?: (
    index: number,
    updatedItem: VoucherDetail,
    fieldName?: string,
  ) => void;
  onAddItem?: () => void;
  onValidationError?: (message: string | null) => void;
  onLookupPrice?: (maVt: string) => Promise<PriceLookupResult | null>;
}

/**
 * Tra cứu danh mục vật tư (DmVt), tự lấy đơn giá/chiết khấu và kiểm tra hợp lệ trước khi thêm dòng mới.
 */
export function useDetailGridEnrich({
  isWarehouse,
  isReturn,
  defaultTt,
  itemsRef,
  maVtInputRefs,
  pendingFocusRowRef,
  onChangeItem,
  onAddItem,
  onValidationError,
  onLookupPrice,
}: UseDetailGridEnrichParams) {
  const validateRow = useCallback(
    (rowIdx: number, trEl?: HTMLTableRowElement | null): string | null => {
      const it = itemsRef.current[rowIdx];
      if (!it) return "Dòng dữ liệu không tồn tại.";

      if (!it.ma_vt || !it.ma_vt.trim()) {
        return `Dòng ${rowIdx + 1}: Vui lòng nhập Mã vật tư trước khi tạo dòng mới!`;
      }
      if (!it.ten_vt || !it.ten_vt.trim()) {
        return `Dòng ${rowIdx + 1}: Mã vật tư chưa hợp lệ (thiếu Tên vật tư)!`;
      }
      if (!it.dvt || !it.dvt.trim()) {
        return `Dòng ${rowIdx + 1}: Thiếu Đơn vị tính (Đvt)!`;
      }
      if (!isWarehouse && !(it.tk_du2 || it.tk_du || "").trim()) {
        return `Dòng ${rowIdx + 1}: Thiếu Tài khoản Có (TK Có)!`;
      }
      if (!it.ma_kho || !it.ma_kho.trim()) {
        return `Dòng ${rowIdx + 1}: Vui lòng chọn hoặc nhập Mã kho!`;
      }

      if (trEl) {
        const rowInputs = Array.from(
          trEl.querySelectorAll<HTMLInputElement>("input:not([data-optional='true'])"),
        );
        for (const inp of rowInputs) {
          if (inp.value.trim() === "") {
            return `Dòng ${rowIdx + 1}: Không được để trống bất kỳ ô bắt buộc nào trong dòng!`;
          }
        }
      }

      const sl9 = Number(it.so_luong9 ?? 0);
      const soTam = Number(it.so_tam ?? 0);
      const heSo8 = Number(it.he_so8 ?? 0);
      const sl8 = Number(it.so_luong8 ?? 0);

      if (isNaN(sl9) || sl9 <= 0) {
        return `Dòng ${rowIdx + 1}: Số lượng phải lớn hơn 0!`;
      }
      if (
        isNaN(soTam) ||
        soTam <= 0 ||
        isNaN(heSo8) ||
        heSo8 <= 0 ||
        isNaN(sl8) ||
        sl8 <= 0
      ) {
        return `Dòng ${rowIdx + 1}: Số tấm, Hệ số và SL bán phải lớn hơn 0!`;
      }

      if (!isWarehouse) {
        const giaNt9 = Number(it.gia_nt9 ?? NaN);
        const tienNt9 = Number(it.tien_nt9 ?? NaN);
        const chietKhau = Number(it.chiet_khau ?? NaN);
        if (isNaN(giaNt9) || isNaN(tienNt9) || isNaN(chietKhau)) {
          return `Dòng ${rowIdx + 1}: Đơn giá, Thành tiền hoặc CK % không hợp lệ!`;
        }
      }

      return null;
    },
    [isWarehouse, itemsRef],
  );

  const tryAddNewRow = useCallback(
    (fromRowIdx: number, trEl?: HTMLTableRowElement | null) => {
      const currentList = itemsRef.current;
      const it = currentList[fromRowIdx];
      const hasMaVt = Boolean(it && it.ma_vt && it.ma_vt.trim());
      const sl = Number(it?.so_luong9 ?? it?.so_luong ?? 0);
      const hasQty = !isNaN(sl) && sl > 0;

      if (!hasMaVt || !hasQty) {
        onValidationError?.(null);
        if (trEl) {
          const inputs = getEditableRowInputs(trEl);
          if (inputs.length > 0) {
            inputs[0].focus();
            inputs[0].select();
            return;
          }
        }
        const currentMaVt = maVtInputRefs.current[fromRowIdx];
        if (currentMaVt) {
          currentMaVt.focus();
          currentMaVt.select();
        }
        return;
      }

      if (fromRowIdx < currentList.length - 1) {
        const nextMaVt = maVtInputRefs.current[fromRowIdx + 1];
        if (nextMaVt) {
          nextMaVt.focus();
          nextMaVt.select();
          return;
        }
      }

      const err = validateRow(fromRowIdx, trEl);
      if (err) {
        onValidationError?.(err);
        return;
      }
      onValidationError?.(null);
      pendingFocusRowRef.current = currentList.length;
      onAddItem?.();
    },
    [itemsRef, maVtInputRefs, onAddItem, onValidationError, pendingFocusRowRef, validateRow],
  );

  const applyRow = useCallback(
    (idx: number, row: VoucherDetail, fieldName?: string) => {
      const next = [...itemsRef.current];
      next[idx] = row;
      itemsRef.current = next;
      onChangeItem?.(idx, row, fieldName);
    },
    [itemsRef, onChangeItem],
  );

  const enrichVatTuRow = useCallback(
    async (idx: number, rawCode: string, hintTenVt?: string) => {
      const cleanCode = (rawCode || "").trim().toUpperCase();
      if (!cleanCode) return;

      const immediate = itemsRef.current[idx];
      if (!immediate) return;
      applyRow(
        idx,
        {
          ...immediate,
          ma_vt: cleanCode,
          ten_vt: hintTenVt ?? immediate.ten_vt,
          gia_tb_tt: defaultTt,
        },
        "MA_VT",
      );

      await initProductIndex();
      let found = await getProductByCode(cleanCode);
      if (!found) {
        const suggestions = await searchProducts(cleanCode);
        const first = suggestions[0];
        if (first) {
          found = await getProductByCode(first.value);
        }
      }

      const latest = itemsRef.current[idx];
      if (!latest) return;
      if ((latest.ma_vt || "").trim().toUpperCase() !== cleanCode) return;

      if (found) {
        const nextLoaiVt = (found.loai_vt || latest.loai_vt || "1").trim();
        const isMut = nextLoaiVt === "2" || nextLoaiVt === "4";
        const isLoai4 = nextLoaiVt === "4";
        const currentSl =
          latest.so_luong9 && latest.so_luong9 > 0 ? latest.so_luong9 : 1;
        const nextAccounts = isReturn
          ? {
              tk: found.tk_vt || latest.tk || "1561",
              tk_du: found.tk_gv || latest.tk_du || "632",
              tk_du2: found.tk_hbtl || latest.tk_du2 || "5212",
            }
          : {
              tk_du2: found.tk_dt || latest.tk_du2 || "5111",
              tk_du: found.tk_vt || latest.tk_du || "1561",
              tk: found.tk_gv || latest.tk || "632",
            };
        applyRow(
          idx,
          {
            ...latest,
            ma_vt: found.ma || cleanCode,
            ten_vt: found.ten || hintTenVt || latest.ten_vt || "",
            dvt: found.dvt || latest.dvt || "",
            dvt_ban: found.dvt_ban || found.dvt || latest.dvt_ban || "",
            loai_vt: nextLoaiVt,
            ma_kho: (found.ma_kho || latest.ma_kho || "K0101")
              .trim()
              .toUpperCase(),
            ...nextAccounts,
            tk_du4: found.tk_ck || latest.tk_du4 || undefined,
            he_so9: found.he_so0 || 1.0,
            so_luong9: currentSl,
            so_tam: isMut
              ? (latest.so_tam ?? 0) > 0
                ? latest.so_tam!
                : 1
              : currentSl,
            he_so8: isLoai4
              ? 1
              : isMut
                ? (latest.he_so8 ?? 0) > 0
                  ? latest.he_so8!
                  : 1
                : 1,
            gia_tb_tt: defaultTt,
          },
          "MA_VT_ENRICHED",
        );
      }

      if (isWarehouse || !onLookupPrice) return;
      const priceRow = itemsRef.current[idx];
      if (!priceRow) return;
      const priceCode = (priceRow.ma_vt || "").trim().toUpperCase();
      if (!priceCode) return;
      if (Number(priceRow.gia_nt9 ?? 0) > 0) return;

      const price = await onLookupPrice(priceCode);
      if (!price) return;

      const afterPrice = itemsRef.current[idx];
      if (!afterPrice) return;
      if ((afterPrice.ma_vt || "").trim().toUpperCase() !== priceCode) return;
      if (Number(afterPrice.gia_nt9 ?? 0) > 0) return;

      applyRow(
        idx,
        {
          ...afterPrice,
          gia_nt9: price.gia_nt9,
          chiet_khau: Math.round(price.chiet_khau || 0),
          gia_tb_tt: defaultTt,
        },
        "GIA_NT9",
      );
    },
    [applyRow, defaultTt, isReturn, isWarehouse, itemsRef, onLookupPrice],
  );

  return {
    tryAddNewRow,
    applyRow,
    enrichVatTuRow,
  };
}
