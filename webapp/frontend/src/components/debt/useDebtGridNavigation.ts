import React, { useCallback } from "react";
import { arrowDir } from "../ui/excelCell";

interface UseDebtGridNavigationParams<T> {
  tableRef: React.MutableRefObject<HTMLTableElement | null>;
  gridScrollRef: React.MutableRefObject<HTMLDivElement | null>;
  gridHeadRef: React.MutableRefObject<HTMLTableSectionElement | null>;
  onSelectRowKey: (key: string) => void;
  onOpenEntry?: (entry: T) => void;
}

/**
 * Điều hướng bàn phím kiểu Excel (↑/↓/←/→, Tab/Shift+Tab, Enter mở phiếu, Ctrl+C copy)
 * dùng chung cho các bảng Sổ công nợ và Đối chiếu công nợ chi tiết.
 */
export function useDebtGridNavigation<T>({
  tableRef,
  gridScrollRef,
  gridHeadRef,
  onSelectRowKey,
  onOpenEntry,
}: UseDebtGridNavigationParams<T>) {
  const ensureRowElementVisible = useCallback(
    (row: HTMLTableRowElement) => {
      const container = gridScrollRef.current;
      if (!container) return;
      const headerHeight = gridHeadRef.current
        ? gridHeadRef.current.getBoundingClientRect().height
        : 0;
      const cRect = container.getBoundingClientRect();
      const rRect = row.getBoundingClientRect();
      const visibleTop = cRect.top + headerHeight;
      const visibleBottom = cRect.top + container.clientHeight;
      if (rRect.top < visibleTop) {
        container.scrollTop -= visibleTop - rRect.top;
      } else if (rRect.bottom > visibleBottom) {
        container.scrollTop += rRect.bottom - visibleBottom;
      }
    },
    [gridHeadRef, gridScrollRef],
  );

  const focusRowCol = useCallback((row: HTMLTableRowElement, colIdx: number) => {
    const td = row.children[colIdx] as HTMLElement | undefined;
    const input =
      td?.querySelector<HTMLInputElement>("input") ||
      row.querySelector<HTMLInputElement>("input");
    if (input) {
      input.focus({ preventScroll: true });
      input.select();
    }
  }, []);

  const handleCellCopy = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      if (el.selectionStart === el.selectionEnd && el.value) {
        e.clipboardData.setData("text/plain", el.value);
        e.preventDefault();
      }
    },
    [],
  );

  const handleCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      colIdx: number,
      entry?: T,
    ) => {
      if (
        e.key === "Enter" &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.altKey &&
        entry &&
        onOpenEntry
      ) {
        e.preventDefault();
        e.stopPropagation();
        onOpenEntry(entry);
        return;
      }

      const dir = arrowDir(e.key);
      const tr = e.currentTarget.closest("tr") as HTMLTableRowElement | null;
      if (!tr) return;

      if (dir === "up" || dir === "down") {
        e.preventDefault();
        e.stopPropagation();
        const allRows = Array.from(
          tableRef.current?.querySelectorAll<HTMLTableRowElement>(
            "tr[data-grid-row='true']",
          ) || [],
        );
        const curRowIdx = allRows.indexOf(tr);
        if (curRowIdx < 0) return;
        const nextIdx =
          dir === "down"
            ? Math.min(curRowIdx + 1, allRows.length - 1)
            : Math.max(curRowIdx - 1, 0);
        const nextTr = allRows[nextIdx];
        if (!nextTr) return;
        const nextKey = nextTr.getAttribute("data-row-key");
        if (nextKey) onSelectRowKey(nextKey);
        focusRowCol(nextTr, colIdx);
        ensureRowElementVisible(nextTr);
        return;
      }

      if (dir === "left" || dir === "right" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        const rowInputs = Array.from(
          tr.querySelectorAll<HTMLInputElement>("input:not([disabled])"),
        );
        const cur = rowInputs.indexOf(e.currentTarget);
        if (cur < 0) return;
        const forward = dir === "right" || (e.key === "Tab" && !e.shiftKey);
        const target = forward ? cur + 1 : cur - 1;
        if (target >= 0 && target < rowInputs.length) {
          rowInputs[target].focus({ preventScroll: true });
          rowInputs[target].select();
          return;
        }
        if (e.key === "Tab") {
          const allRows = Array.from(
            tableRef.current?.querySelectorAll<HTMLTableRowElement>(
              "tr[data-grid-row='true']",
            ) || [],
          );
          const curRowIdx = allRows.indexOf(tr);
          const nextRowIdx = curRowIdx + (forward ? 1 : -1);
          const nextTr = allRows[nextRowIdx];
          if (nextTr) {
            const nextKey = nextTr.getAttribute("data-row-key");
            if (nextKey) onSelectRowKey(nextKey);
            const nextInputs = Array.from(
              nextTr.querySelectorAll<HTMLInputElement>("input:not([disabled])"),
            );
            const nextInp = forward
              ? nextInputs[0]
              : nextInputs[nextInputs.length - 1];
            if (nextInp) {
              nextInp.focus({ preventScroll: true });
              nextInp.select();
              ensureRowElementVisible(nextTr);
            }
          }
        }
      }
    },
    [
      ensureRowElementVisible,
      focusRowCol,
      onOpenEntry,
      onSelectRowKey,
      tableRef,
    ],
  );

  return {
    handleCellCopy,
    handleCellKeyDown,
  };
}
