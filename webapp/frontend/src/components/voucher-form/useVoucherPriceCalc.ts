import { useCallback, useRef, useState } from "react";
import { VoucherDetail } from "../../types/voucher";
import { DetailGridHandle } from "../DetailGrid";
import {
  applyCalculatedValueToCell,
  extractGridCellNumber,
  isEditableGridInput,
} from "../GlobalGridCalculator";
import { isModalOpen } from "../../lib/modalLock";

interface UseVoucherPriceCalcParams {
  isWarehouse: boolean;
  isSuspended: boolean;
  isEditable: boolean;
  items: VoucherDetail[];
  activeRowIndex: number;
  itemsLatestRef: React.MutableRefObject<VoucherDetail[]>;
  detailGridRef: React.RefObject<DetailGridHandle | null>;
  handleItemChange: (
    idx: number,
    updatedItem: VoucherDetail,
    fieldName?: string,
  ) => void;
}

/**
 * Quản lý modal máy tính giá (Alt+C / F4) và khôi phục focus ô lưới sau khi áp dụng giá.
 */
export function useVoucherPriceCalc({
  isWarehouse,
  isSuspended,
  isEditable,
  items,
  activeRowIndex,
  itemsLatestRef,
  detailGridRef,
  handleItemChange,
}: UseVoucherPriceCalcParams) {
  const [showPriceCalc, setShowPriceCalc] = useState<boolean>(false);
  const [calcInitialPrice, setCalcInitialPrice] = useState<number>(0);
  const [calcTargetLabel, setCalcTargetLabel] = useState<string | undefined>(
    undefined,
  );
  const beforeCalcFocusRef = useRef<HTMLElement | null>(null);
  const calcTargetInputRef = useRef<HTMLInputElement | null>(null);

  const handleOpenPriceCalc = useCallback(() => {
    if (isWarehouse || isSuspended || !isEditable || items.length === 0) return;
    if (showPriceCalc || isModalOpen()) return;
    const activeEl = document.activeElement as HTMLElement | null;
    beforeCalcFocusRef.current = activeEl;
    calcTargetInputRef.current = null;
    setCalcTargetLabel(undefined);

    const latestItems = itemsLatestRef.current;
    const safeIdx = Math.max(
      0,
      Math.min(activeRowIndex, latestItems.length - 1),
    );
    let nextInit = Number(latestItems[safeIdx]?.gia_nt9 ?? 0);

    if (
      activeEl instanceof HTMLInputElement &&
      activeEl.closest('[data-purpose="ledger-table-container"]')
    ) {
      const td = activeEl.closest("td");
      const table = activeEl.closest("table");
      const colIdx = td ? td.cellIndex : -1;
      const ths = table?.querySelectorAll("thead th");
      const headerText =
        colIdx >= 0 && ths?.[colIdx]
          ? (ths[colIdx].textContent || "").replace(/\s+/g, " ").trim()
          : "";
      const { isNumeric, value } = extractGridCellNumber(
        activeEl.value,
        activeEl,
        td,
        headerText,
      );
      if (isNumeric && isEditableGridInput(activeEl)) {
        nextInit = value;
        if (activeEl.dataset.field !== "gia_nt9") {
          calcTargetInputRef.current = activeEl;
          setCalcTargetLabel(headerText || "giá trị");
        }
      }
      activeEl.blur();
    }

    setCalcInitialPrice(nextInit);
    setShowPriceCalc(true);
  }, [
    isWarehouse,
    isSuspended,
    isEditable,
    items.length,
    activeRowIndex,
    showPriceCalc,
    itemsLatestRef,
  ]);

  const handleClosePriceCalc = useCallback(() => {
    setShowPriceCalc(false);
    calcTargetInputRef.current = null;
    setCalcTargetLabel(undefined);
    const prevEl = beforeCalcFocusRef.current;
    beforeCalcFocusRef.current = null;
    if (prevEl && document.contains(prevEl)) {
      window.setTimeout(() => prevEl.focus(), 0);
    }
  }, []);

  const handleApplyCalculatedPrice = useCallback(
    (calculatedPrice: number) => {
      const targetInput = calcTargetInputRef.current;
      calcTargetInputRef.current = null;
      setCalcTargetLabel(undefined);
      const prevEl = beforeCalcFocusRef.current;
      beforeCalcFocusRef.current = null;
      setShowPriceCalc(false);

      if (
        targetInput &&
        targetInput.isConnected &&
        isEditableGridInput(targetInput)
      ) {
        applyCalculatedValueToCell(targetInput, calculatedPrice);
        if (prevEl && prevEl.isConnected) {
          window.setTimeout(() => prevEl.focus(), 0);
        }
        return;
      }

      const safeIdx = Math.max(0, Math.min(activeRowIndex, items.length - 1));
      const targetRow = itemsLatestRef.current[safeIdx] ?? items[safeIdx];
      if (targetRow) {
        // Cột 10 trong DetailGrid (variant="form") là ô Đơn giá (gia_nt9)
        detailGridRef.current?.scheduleFocusCell(safeIdx, 10);
        handleItemChange(
          safeIdx,
          { ...targetRow, gia_nt9: calculatedPrice },
          "GIA_NT9",
        );
      }
    },
    [activeRowIndex, items, itemsLatestRef, detailGridRef, handleItemChange],
  );

  return {
    showPriceCalc,
    calcInitialPrice,
    calcTargetLabel,
    handleOpenPriceCalc,
    handleClosePriceCalc,
    handleApplyCalculatedPrice,
  };
}
