import { useCallback, useEffect, useRef } from "react";
import { VoucherDetail } from "../../types/voucher";
import { VfpNavDir } from "../ui/VfpLookupCell";
import { arrowDir } from "../ui/excelCell";
import type { DetailGridHandle } from "../DetailGrid";

interface UseDetailGridNavParams {
  items: VoucherDetail[];
  variant: "list" | "form";
  editable: boolean;
  currentActiveRow: number;
  tableRef: React.RefObject<HTMLTableElement>;
  maVtInputRefs: React.MutableRefObject<Record<number, HTMLInputElement | null>>;
  pendingFocusRowRef: React.MutableRefObject<number | null>;
  gridRef?: React.RefObject<DetailGridHandle | null>;
  tryAddNewRow: (fromRowIdx: number, trEl?: HTMLTableRowElement | null) => void;
  onDeleteItem?: (index: number) => void;
}

/**
 * Điều hướng bàn phím Excel/VFP, khôi phục focus ô & sao chép ô cho DetailGrid.
 */
export function useDetailGridNav({
  items,
  variant,
  editable,
  currentActiveRow,
  tableRef,
  maVtInputRefs,
  pendingFocusRowRef,
  gridRef,
  tryAddNewRow,
  onDeleteItem,
}: UseDetailGridNavParams) {
  const pendingFocusCellRef = useRef<{
    rowIdx: number;
    colIdx?: number;
  } | null>(null);
  const lastFocusedCellRef = useRef<{
    rowIdx: number;
    colIdx?: number;
  } | null>(null);

  const ensureTrVisible = useCallback((tr: HTMLTableRowElement | null) => {
    if (!tr) return;
    const table = tr.closest("table");
    const container = table?.parentElement;
    if (!table || !container) return;
    const thead = table.querySelector("thead");
    const headerHeight = thead ? thead.getBoundingClientRect().height : 0;
    const cRect = container.getBoundingClientRect();
    const rRect = tr.getBoundingClientRect();
    const visibleTop = cRect.top + headerHeight;
    const visibleBottom = cRect.top + container.clientHeight;
    if (rRect.top < visibleTop) {
      container.scrollTop -= visibleTop - rRect.top;
    } else if (rRect.bottom > visibleBottom) {
      container.scrollTop += rRect.bottom - visibleBottom;
    }
  }, []);

  const handleReadOnlyCopy = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      if (el.selectionStart === el.selectionEnd && el.value) {
        e.clipboardData.setData("text/plain", el.value);
        e.preventDefault();
      }
    },
    [],
  );

  const handleReadOnlyCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (
        e.key === "Enter" &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.altKey &&
        variant === "form" &&
        editable
      ) {
        e.preventDefault();
        e.stopPropagation();
        const el = e.currentTarget;
        const tr = el.closest("tr");
        const td = el.closest("td");
        if (!tr || !td) return;
        const cells = Array.from(tr.children);
        const currCol = cells.indexOf(td);
        for (let i = currCol + 1; i < cells.length; i++) {
          const nextEditable = cells[i].querySelector<HTMLInputElement>(
            "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
          );
          if (nextEditable) {
            nextEditable.focus({ preventScroll: true });
            nextEditable.select();
            return;
          }
        }
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur();
        return;
      }

      const dir = arrowDir(e.key);
      if (dir === "up" || dir === "down") {
        e.preventDefault();
        e.stopPropagation();
        const el = e.currentTarget;
        const tr = el.closest("tr");
        const tbody = tr?.parentElement;
        if (!tr || !tbody) return;
        const rows = Array.from(
          tbody.querySelectorAll<HTMLTableRowElement>("tr"),
        );
        const rowIdx = rows.indexOf(tr);
        const targetRow = rows[rowIdx + (dir === "down" ? 1 : -1)];
        if (!targetRow) return;
        const td = el.closest("td");
        const cellIdx = td ? Array.from(tr.children).indexOf(td) : -1;
        if (cellIdx < 0) return;
        const targetCell = targetRow.children[cellIdx] as
          | HTMLElement
          | undefined;
        const targetInput =
          targetCell?.querySelector<HTMLInputElement>("input");
        if (targetInput) {
          targetInput.focus({ preventScroll: true });
          targetInput.select();
          ensureTrVisible(targetRow);
        }
        return;
      }

      if (dir === "left" || dir === "right" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        const el = e.currentTarget;
        const tr = el.closest("tr");
        if (!tr) return;
        const rowInputs = Array.from(
          tr.querySelectorAll<HTMLInputElement>("input:not([disabled])"),
        );
        const idx = rowInputs.indexOf(el);
        if (idx < 0) return;
        const forward = dir === "right" || (e.key === "Tab" && !e.shiftKey);
        const targetIdx = forward ? idx + 1 : idx - 1;
        if (targetIdx >= 0 && targetIdx < rowInputs.length) {
          rowInputs[targetIdx].focus({ preventScroll: true });
          rowInputs[targetIdx].select();
          return;
        }
        if (e.key === "Tab") {
          const tbody = tr.parentElement;
          if (!tbody) return;
          const rows = Array.from(
            tbody.querySelectorAll<HTMLTableRowElement>("tr"),
          );
          const rowIdx = rows.indexOf(tr);
          const targetRow = rows[rowIdx + (forward ? 1 : -1)];
          if (!targetRow) return;
          const nextRowInputs = Array.from(
            targetRow.querySelectorAll<HTMLInputElement>(
              "input:not([disabled])",
            ),
          );
          const wrapInput = forward
            ? nextRowInputs[0]
            : nextRowInputs[nextRowInputs.length - 1];
          if (wrapInput) {
            wrapInput.focus({ preventScroll: true });
            wrapInput.select();
            ensureTrVisible(targetRow);
          }
        }
      }
    },
    [ensureTrVisible, variant, editable],
  );

  // Imperative handle cho VoucherForm
  useEffect(() => {
    if (gridRef) {
      (gridRef as React.MutableRefObject<DetailGridHandle | null>).current = {
        focusMaVt: (rowIndex: number) => {
          const doFocus = () => {
            let el = maVtInputRefs.current[rowIndex];
            if (!el && tableRef.current) {
              const rows = tableRef.current.querySelectorAll("tbody tr");
              if (rows[rowIndex]) {
                el =
                  rows[rowIndex].querySelector<HTMLInputElement>(
                    "input[data-vfp-lookup='true']",
                  ) || rows[rowIndex].querySelector<HTMLInputElement>("input");
              }
            }
            if (el) {
              el.scrollIntoView?.({ block: "nearest", inline: "nearest" });
              el.focus();
              el.select();
            }
          };
          doFocus();
          setTimeout(doFocus, 25);
        },
        getFocusedColumnIndex: () => {
          const activeEl = document.activeElement;
          const table = tableRef.current;
          if (
            !table ||
            !(activeEl instanceof HTMLInputElement) ||
            !table.contains(activeEl)
          ) {
            return undefined;
          }
          const td = activeEl.closest("td");
          const tr = td?.closest("tr");
          if (!td || !tr) return undefined;
          const idx = Array.from(tr.children).indexOf(td);
          return idx >= 0 ? idx : undefined;
        },
        scheduleFocusCell: (rowIndex: number, colIndex?: number) => {
          pendingFocusCellRef.current = { rowIdx: rowIndex, colIdx: colIndex };
        },
      };
    }
    return () => {
      if (gridRef) {
        (gridRef as React.MutableRefObject<DetailGridHandle | null>).current =
          null;
      }
    };
  }, [gridRef, maVtInputRefs, tableRef]);

  const prevItemsLenRef = useRef<number>(items.length);
  useEffect(() => {
    const prevLen = prevItemsLenRef.current;
    prevItemsLenRef.current = items.length;

    if (pendingFocusCellRef.current !== null) {
      const { rowIdx, colIdx } = pendingFocusCellRef.current;
      pendingFocusCellRef.current = null;
      pendingFocusRowRef.current = null;

      const focusTargetCell = () => {
        const rows =
          tableRef.current?.querySelectorAll<HTMLTableRowElement>("tbody tr");
        const targetRow = rows?.[rowIdx];
        if (!targetRow) return;

        let targetInput: HTMLInputElement | null = null;
        if (colIdx !== undefined) {
          const td = targetRow.children[colIdx] as HTMLElement | undefined;
          targetInput =
            td?.querySelector<HTMLInputElement>(
              "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
            ) || null;
        }
        if (!targetInput) {
          targetInput =
            targetRow.querySelector<HTMLInputElement>(
              "input[data-vfp-lookup='true']:not([disabled]):not([data-readonly='true'])",
            ) ||
            maVtInputRefs.current[rowIdx] ||
            targetRow.querySelector<HTMLInputElement>(
              "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
            ) ||
            targetRow.querySelector<HTMLInputElement>("input");
        }
        if (targetInput) {
          targetInput.focus({ preventScroll: true });
          targetInput.select();
          ensureTrVisible(targetRow);
        }
      };

      focusTargetCell();
      window.requestAnimationFrame(() => {
        if (
          tableRef.current &&
          !tableRef.current.contains(document.activeElement)
        ) {
          focusTargetCell();
        }
      });
      return;
    }

    const targetIdx =
      pendingFocusRowRef.current !== null
        ? pendingFocusRowRef.current
        : items.length > prevLen
          ? items.length - 1
          : null;
    if (targetIdx !== null) {
      pendingFocusRowRef.current = null;
      setTimeout(() => {
        const el = maVtInputRefs.current[targetIdx];
        if (el) {
          el.focus();
          el.select();
        }
      }, 20);
    }
  }, [items, ensureTrVisible, maVtInputRefs, pendingFocusRowRef, tableRef]);

  const getGridInputs = useCallback((el: HTMLElement): HTMLInputElement[] => {
    const table = el.closest("table");
    if (!table) return [];
    return Array.from(
      table.querySelectorAll<HTMLInputElement>(
        "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
      ),
    );
  }, []);

  const getRowInputs = useCallback((el: HTMLElement): HTMLInputElement[] => {
    const tr = el.closest("tr");
    if (!tr) return [];
    return Array.from(
      tr.querySelectorAll<HTMLInputElement>(
        "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
      ),
    );
  }, []);

  const navigateCellInRow = useCallback(
    (
      dir: "left" | "right" | "next" | "prev",
      el: HTMLInputElement,
      opts: { wrap?: boolean } = {},
    ) => {
      const inputs = getRowInputs(el);
      const idx = inputs.indexOf(el);
      if (idx < 0) return;

      if (dir === "left" || dir === "right") {
        const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
        const atEnd =
          el.selectionStart === el.value.length &&
          el.selectionEnd === el.value.length;
        if (dir === "left" && !atStart) return;
        if (dir === "right" && !atEnd) return;
      }

      const forward = dir === "right" || dir === "next";
      const targetIdx = forward ? idx + 1 : idx - 1;

      if (targetIdx >= 0 && targetIdx < inputs.length) {
        inputs[targetIdx].focus();
        inputs[targetIdx].select();
        return;
      }

      if (opts.wrap) {
        const tr = el.closest("tr");
        const tbody = tr?.parentElement;
        if (!tr || !tbody) return;
        const rows = Array.from(tbody.querySelectorAll("tr"));
        const rowIdx = rows.indexOf(tr);
        const targetRow = rows[rowIdx + (forward ? 1 : -1)];
        if (!targetRow) return;
        const td = el.closest("td");
        const cellIdx = td ? Array.from(tr.children).indexOf(td) : -1;
        if (cellIdx < 0) return;
        const targetCell = targetRow.children[cellIdx] as
          | HTMLElement
          | undefined;
        const targetInput = targetCell?.querySelector<HTMLInputElement>(
          "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
        );
        if (targetInput) {
          targetInput.focus();
          targetInput.select();
        }
      }
    },
    [getRowInputs],
  );

  const navigateCell = useCallback(
    (dir: VfpNavDir, el: HTMLInputElement) => {
      if (dir === "up" || dir === "down") {
        const tr = el.closest("tr");
        const tbody = tr?.parentElement;
        if (!tr || !tbody) return;
        const rows = Array.from(tbody.querySelectorAll("tr"));
        const rowIdx = rows.indexOf(tr);
        const targetRow = rows[rowIdx + (dir === "down" ? 1 : -1)];
        if (!targetRow) return;
        const td = el.closest("td");
        const cellIdx = td ? Array.from(tr.children).indexOf(td) : -1;
        if (cellIdx < 0) return;
        const targetCell = targetRow.children[cellIdx] as
          | HTMLElement
          | undefined;
        let targetInput =
          targetCell?.querySelector<HTMLInputElement>(
            "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
          ) ||
          targetCell?.querySelector<HTMLInputElement>(
            "input.grid-cell-input:not([disabled])",
          );
        if (!targetInput) {
          const rowCells = Array.from(targetRow.children);
          for (let offset = 1; offset < rowCells.length; offset++) {
            for (const candidateIdx of [cellIdx - offset, cellIdx + offset]) {
              if (candidateIdx < 0 || candidateIdx >= rowCells.length)
                continue;
              const candidate = (
                rowCells[candidateIdx] as HTMLElement | undefined
              )?.querySelector<HTMLInputElement>(
                "input.grid-cell-input:not([disabled]):not([data-readonly='true'])",
              );
              if (candidate) {
                targetInput = candidate;
                break;
              }
            }
            if (targetInput) break;
          }
        }
        if (targetInput) {
          targetInput.focus({ preventScroll: true });
          targetInput.select();
          ensureTrVisible(targetRow as HTMLTableRowElement);
        }
        return;
      }
      const inputs = getGridInputs(el);
      const idx = inputs.indexOf(el);
      if (idx < 0) return;
      const nextIdx = dir === "next" ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < inputs.length) {
        inputs[nextIdx].focus();
        inputs[nextIdx].select();
      }
    },
    [ensureTrVisible, getGridInputs],
  );

  const handleCellNavigate = useCallback(
    (dir: VfpNavDir, el: HTMLInputElement, rowIdx: number) => {
      if (dir === "left" || dir === "right") {
        navigateCellInRow(dir === "left" ? "prev" : "next", el);
        return;
      }
      if (dir === "prev") {
        navigateCellInRow("prev", el, { wrap: true });
        return;
      }
      if (dir === "up" || dir === "down") {
        navigateCell(dir, el);
        return;
      }
      const inputs = getRowInputs(el);
      const idx = inputs.indexOf(el);
      if (idx === inputs.length - 1) {
        tryAddNewRow(rowIdx, el.closest("tr"));
        return;
      }
      navigateCellInRow("next", el);
    },
    [getRowInputs, navigateCell, navigateCellInRow, tryAddNewRow],
  );

  const handleCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIdx: number,
      isTtCell: boolean = false,
    ) => {
      if (e.key === "F8") {
        e.preventDefault();
        e.stopPropagation();
        onDeleteItem?.(rowIdx);
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.blur();
        return;
      }

      const dir = arrowDir(e.key);
      if (dir) {
        e.preventDefault();
        handleCellNavigate(dir, e.currentTarget, rowIdx);
        return;
      }

      if (
        e.key === "Enter" &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        const current = e.currentTarget;

        if (isTtCell) {
          const tr = current.closest("tr");
          tryAddNewRow(rowIdx, tr);
          return;
        }

        const inputs = getRowInputs(current);
        const currIdx = inputs.indexOf(current);
        if (currIdx >= 0 && currIdx < inputs.length - 1) {
          inputs[currIdx + 1].focus();
          inputs[currIdx + 1].select();
        } else if (currIdx === inputs.length - 1) {
          const tr = current.closest("tr");
          tryAddNewRow(rowIdx, tr);
        }
      } else if (e.key === "Tab") {
        e.preventDefault();
        navigateCellInRow(e.shiftKey ? "prev" : "next", e.currentTarget, {
          wrap: true,
        });
      }
    },
    [getRowInputs, handleCellNavigate, navigateCellInRow, onDeleteItem, tryAddNewRow],
  );

  const handleFormTableFocusCapture = useCallback(
    (e: React.FocusEvent<HTMLTableElement>) => {
      const target = e.target;
      const table = tableRef.current;
      if (!table || !(target instanceof HTMLElement)) return;
      const tr = target.closest("tbody tr");
      const td = target.closest("td");
      if (!tr || !td) return;
      const rowIdx = Array.from(table.querySelectorAll("tbody tr")).indexOf(
        tr as HTMLTableRowElement,
      );
      if (rowIdx < 0) return;
      const colIdx = Array.from(tr.children).indexOf(td);
      lastFocusedCellRef.current = {
        rowIdx,
        colIdx: colIdx >= 0 ? colIdx : undefined,
      };
    },
    [tableRef],
  );

  const handleFormGridMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const container = e.currentTarget;
      const rect = container.getBoundingClientRect();
      if (
        e.clientX - rect.left >= container.clientWidth ||
        e.clientY - rect.top >= container.clientHeight
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        !target ||
        target.closest("tbody tr") ||
        target.closest("button, input, select, textarea, a, [role='button']")
      ) {
        return;
      }

      e.preventDefault();

      const table = tableRef.current;
      if (!table) return;
      const activeEl = document.activeElement;
      if (activeEl && table.contains(activeEl)) {
        return;
      }

      const rows = Array.from(table.querySelectorAll("tbody tr"));
      if (rows.length === 0) return;

      const tryFocusInRow = (rowIdx: number, colIdx?: number): boolean => {
        const row = rows[rowIdx];
        if (!row) return false;
        if (typeof colIdx === "number") {
          const cell = row.children[colIdx];
          const input = cell?.querySelector<HTMLInputElement>(
            "input:not(:disabled)",
          );
          if (input) {
            input.focus({ preventScroll: true });
            return true;
          }
        }
        const maVt = maVtInputRefs.current[rowIdx];
        if (maVt && !maVt.disabled) {
          maVt.focus({ preventScroll: true });
          return true;
        }
        const anyInput = row.querySelector<HTMLInputElement>(
          "input:not(:disabled)",
        );
        if (anyInput) {
          anyInput.focus({ preventScroll: true });
          return true;
        }
        return false;
      };

      const last = lastFocusedCellRef.current;
      if (last && tryFocusInRow(last.rowIdx, last.colIdx)) {
        return;
      }
      if (tryFocusInRow(currentActiveRow)) {
        return;
      }
      tryFocusInRow(0);
    },
    [currentActiveRow, maVtInputRefs, tableRef],
  );

  return {
    getRowInputs,
    handleReadOnlyCopy,
    handleReadOnlyCellKeyDown,
    handleCellNavigate,
    handleCellKeyDown,
    handleFormTableFocusCapture,
    handleFormGridMouseDown,
  };
}
