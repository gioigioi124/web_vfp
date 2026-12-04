import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { parseNumberInput } from "../lib/format";

const PriceCalculatorModal = lazy(() =>
  import("./PriceCalculatorModal").then((m) => ({
    default: m.PriceCalculatorModal,
  })),
);

const CODE_HEADER_RE =
  /^(#|stt|ctừ|loại|mã|số ct|số phiếu|số hđ|số chứng từ|ngày|tk|tài khoản|người|đvt|địa chỉ|đối tượng|tên|diễn giải|khách|tt|kho|xe)/i;
const NUM_HEADER_RE =
  /(số lượng|sl\b|số tấm|tấm|hệ số|đơn giá|giá|thành tiền|tiền|ps\s*(nợ|có|tăng|giảm)|phát sinh|lũy kế|dư|tồn|nhập|xuất|ck|chiết khấu|thuế|vat|hạn mức|cộng|tổng|số dư)/i;

interface GridCalcSession {
  targetInput: HTMLInputElement | null;
  readOnly: boolean;
  initialValue: number;
  rowNumber: number;
  contextLabel: string;
  itemName?: string;
}

export function applyCalculatedValueToCell(
  inputEl: HTMLInputElement,
  value: number,
): void {
  const customEv = new CustomEvent("vfp:calc-apply", {
    cancelable: true,
    detail: { value },
  });
  const notPrevented = inputEl.dispatchEvent(customEv);
  if (notPrevented) {
    // Fallback cho ô <input> controlled thông thường (vd TruckDetailGrid)
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    if (setter) {
      setter.call(inputEl, String(value));
    } else {
      inputEl.value = String(value);
    }
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

export function isEditableGridInput(el: Element | null): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  if (el.disabled || el.readOnly || el.dataset.readonly === "true") return false;
  const type = (el.type || "text").toLowerCase();
  if (
    type === "checkbox" ||
    type === "radio" ||
    type === "button" ||
    type === "submit" ||
    type === "hidden"
  ) {
    return false;
  }
  return Boolean(el.closest("table.xl-grid, table.dense-table"));
}

export function isNumericGridCell(
  inputEl: HTMLInputElement | null,
  td: HTMLElement | null,
  headerText: string,
): boolean {
  if (
    inputEl &&
    (inputEl.inputMode === "decimal" || inputEl.inputMode === "numeric")
  ) {
    return true;
  }
  const cleanHeader = headerText.trim();
  const isCodeCol = cleanHeader ? CODE_HEADER_RE.test(cleanHeader) : false;
  if (cleanHeader && NUM_HEADER_RE.test(cleanHeader) && !isCodeCol) {
    return true;
  }
  const alignedRight =
    Boolean(inputEl?.classList.contains("text-right")) ||
    Boolean(td?.classList.contains("text-right")) ||
    (inputEl ? window.getComputedStyle(inputEl).textAlign === "right" : false) ||
    (td ? window.getComputedStyle(td).textAlign === "right" : false);
  return alignedRight && !isCodeCol;
}

export function extractGridCellNumber(
  rawText: string,
  inputEl: HTMLInputElement | null,
  td: HTMLElement | null,
  headerText: string,
): { isNumeric: boolean; value: number } {
  const isNumeric = isNumericGridCell(inputEl, td, headerText);
  if (!isNumeric) return { isNumeric: false, value: 0 };

  const cleaned = rawText
    .replace(/\u00A0/g, " ")
    .replace(/[₫đ%]/gi, "")
    .trim();
  if (!cleaned || cleaned === "—" || cleaned === "-" || cleaned === "/ /") {
    return { isNumeric: true, value: 0 };
  }
  if (/[a-zA-ZÀ-ỹ/:]/.test(cleaned)) {
    return { isNumeric: false, value: 0 };
  }
  if (!/^-?[\d\s.,]+$/.test(cleaned)) {
    return { isNumeric: false, value: 0 };
  }
  const parsed = parseNumberInput(cleaned);
  return {
    isNumeric: true,
    value: Number.isFinite(parsed) ? parsed : 0,
  };
}

function getTopmostGridScope(): ParentNode {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"]'),
  ).filter((d) => d.offsetParent !== null || d.getClientRects().length > 0);
  if (dialogs.length > 0) {
    return dialogs[dialogs.length - 1];
  }
  return document;
}

function findGridContextFromTarget(
  rawTarget: HTMLElement | null,
): {
  table: HTMLTableElement;
  tr: HTMLTableRowElement | null;
  td: HTMLTableCellElement | null;
  inputEl: HTMLInputElement | null;
} | null {
  if (!rawTarget || !rawTarget.isConnected) return null;
  const table = rawTarget.closest<HTMLTableElement>(
    "table.xl-grid, table.dense-table",
  );
  if (!table || (table.offsetParent === null && table.getClientRects().length === 0)) {
    return null;
  }
  const td = rawTarget.closest<HTMLTableCellElement>("td, th");
  const tr = rawTarget.closest<HTMLTableRowElement>("tr");
  let inputEl: HTMLInputElement | null = null;
  if (rawTarget instanceof HTMLInputElement) {
    inputEl = rawTarget;
  } else if (td) {
    inputEl = td.querySelector<HTMLInputElement>(
      'input:not([type="checkbox"]):not([type="radio"])',
    );
  }
  return { table, tr, td, inputEl };
}

function buildSessionFromGrid(
  ctx: {
    table: HTMLTableElement;
    tr: HTMLTableRowElement | null;
    td: HTMLTableCellElement | null;
    inputEl: HTMLInputElement | null;
  },
): GridCalcSession {
  const { table, tr, td, inputEl } = ctx;
  const colIdx = td ? td.cellIndex : -1;
  const headerCells = table.querySelectorAll<HTMLTableCellElement>("thead th");
  const headerText =
    colIdx >= 0 && headerCells[colIdx]
      ? (headerCells[colIdx].textContent || "").replace(/\s+/g, " ").trim()
      : "";

  const rowHeadText = tr
    ?.querySelector<HTMLElement>("td.xl-rowhead")
    ?.textContent?.trim();
  const parsedRowHead = rowHeadText ? Number(rowHeadText) : NaN;
  const bodyRows = Array.from(
    table.querySelectorAll<HTMLTableRowElement>("tbody tr"),
  );
  const trIndex = tr ? bodyRows.indexOf(tr) : -1;
  const rowNumber =
    Number.isFinite(parsedRowHead) && parsedRowHead > 0
      ? parsedRowHead
      : trIndex >= 0
        ? trIndex + 1
        : 1;

  const rawText = inputEl ? inputEl.value : td?.textContent || "";
  const { isNumeric, value } = extractGridCellNumber(
    rawText,
    inputEl,
    td,
    headerText,
  );
  const editable =
    isNumeric &&
    inputEl !== null &&
    isEditableGridInput(inputEl);

  const rowDisplayLabel = rowHeadText || `#${rowNumber}`;
  const contextLabel = headerText
    ? `${headerText} · Dòng ${rowDisplayLabel}`
    : `Dòng ${rowDisplayLabel}`;

  return {
    targetInput: editable ? inputEl : null,
    readOnly: !editable,
    initialValue: isNumeric ? value : 0,
    rowNumber,
    contextLabel,
  };
}

/**
 * Bộ lắng nghe phím tắt toàn cục `Alt+C` để bật Máy tính ở bất kỳ ô/lưới Excel nào.
 * - Ô số đang sửa được -> điền thẳng kết quả vào chính ô đó khi nhấn Enter.
 * - Ô chỉ đọc (danh sách, sổ nợ, báo cáo...) -> hiện kết quả để xem / tự copy thủ công.
 */
export const GlobalGridCalculator: React.FC = () => {
  const [session, setSession] = useState<GridCalcSession | null>(null);
  const lastGridCellRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const trackCell = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-purpose="grid-calculator-modal"]')) return;
      if (target.closest("table.xl-grid, table.dense-table")) {
        lastGridCellRef.current = target;
      }
    };
    document.addEventListener("focusin", trackCell, true);
    document.addEventListener("pointerdown", trackCell, true);
    return () => {
      document.removeEventListener("focusin", trackCell, true);
      document.removeEventListener("pointerdown", trackCell, true);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        (e.key.toLowerCase() !== "c" && e.code !== "KeyC")
      ) {
        return;
      }
      if (document.querySelector('[data-purpose="grid-calculator-modal"]')) {
        return;
      }

      const scope = getTopmostGridScope();
      const activeEl =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;

      let ctx =
        activeEl && (scope === document || scope.contains(activeEl))
          ? findGridContextFromTarget(activeEl)
          : null;

      const activeIsNonGridInput =
        !ctx &&
        (activeEl instanceof HTMLInputElement ||
          activeEl instanceof HTMLTextAreaElement ||
          activeEl instanceof HTMLSelectElement);

      if (!ctx && !activeIsNonGridInput && lastGridCellRef.current) {
        const lastEl = lastGridCellRef.current;
        if (scope === document || scope.contains(lastEl)) {
          ctx = findGridContextFromTarget(lastEl);
        }
      }

      if (!ctx && !activeIsNonGridInput) {
        // Fallback: tìm bảng grid đang hiển thị trong phạm vi trên cùng
        const grids = Array.from(
          scope.querySelectorAll<HTMLTableElement>(
            "table.xl-grid, table.dense-table",
          ),
        ).filter(
          (t) => t.offsetParent !== null || t.getClientRects().length > 0,
        );
        if (grids.length > 0) {
          const table = grids[0];
          const activeRow =
            table.querySelector<HTMLTableRowElement>("tr.xl-row-active") ||
            table.querySelector<HTMLTableRowElement>("tbody tr");
          ctx = {
            table,
            tr: activeRow,
            td: null,
            inputEl: null,
          };
        }
      }

      if (!ctx) return;

      e.preventDefault();
      e.stopPropagation();
      setSession(buildSessionFromGrid(ctx));
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  if (!session) return null;

  return (
    <Suspense fallback={null}>
      <PriceCalculatorModal
        isOpen
        rowNumber={session.rowNumber}
        contextLabel={session.contextLabel}
        itemName={session.itemName}
        initialValue={session.initialValue}
        readOnly={session.readOnly}
        titleText={
          session.readOnly ? "Alt+C: Máy tính (chỉ xem)" : "Alt+C: Máy tính"
        }
        applyLabel="Điền vào ô"
        onApply={(val) => {
          const targetInput = session.targetInput;
          setSession(null);
          if (targetInput && targetInput.isConnected) {
            applyCalculatedValueToCell(targetInput, val);
          }
        }}
        onClose={() => setSession(null)}
      />
    </Suspense>
  );
};
