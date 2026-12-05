import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { VoucherHeader } from "../../types/voucher";
import { isModalOpen } from "../../lib/modalLock";
import { arrowDir, selectAllLater } from "../ui/excelCell";

function isEditableTarget(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLInputElement) {
    if (el.readOnly) return false;
    const t = (el.getAttribute("type") || "text").toLowerCase();
    return [
      "text",
      "search",
      "email",
      "password",
      "tel",
      "url",
      "number",
      "date",
    ].includes(t);
  }
  if (el instanceof HTMLTextAreaElement) {
    return !el.readOnly;
  }
  if (el instanceof HTMLSelectElement) {
    return true;
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

interface UseMasterGridNavParams {
  vouchers: VoucherHeader[];
  loading: boolean;
  selectedStt: string | null;
  onSelectStt: (stt: string) => void;
  masterScrollRef: React.RefObject<HTMLDivElement>;
  masterHeadRef: React.RefObject<HTMLTableSectionElement>;
  detailSectionRef: React.RefObject<HTMLElement>;
  rowRefs: React.MutableRefObject<Record<string, HTMLTableRowElement | null>>;
}

/**
 * Hook quản lý điều hướng bàn phím kiểu Excel, căn dòng & khôi phục cuộn khi in cho VoucherList.
 */
export function useMasterGridNav({
  vouchers,
  loading,
  selectedStt,
  onSelectStt,
  masterScrollRef,
  masterHeadRef,
  detailSectionRef,
  rowRefs,
}: UseMasterGridNavParams) {
  const activeColRef = useRef<number>(3);
  const scrollTimerRef = useRef<number | null>(null);
  const hasAlignedRef = useRef<boolean>(false);
  const prevAlignedSttRef = useRef<string | null>(null);
  const userSelectedSttRef = useRef<string | null>(null);
  const prePrintScrollTopRef = useRef<number | null>(null);

  const clearScheduledScroll = useCallback(() => {
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearScheduledScroll();
  }, [clearScheduledScroll]);

  const measureRowPosition = useCallback(
    (container: HTMLDivElement, row: HTMLTableRowElement) => {
      const headerHeight = masterHeadRef.current
        ? masterHeadRef.current.getBoundingClientRect().height
        : 0;
      const cRect = container.getBoundingClientRect();
      const rRect = row.getBoundingClientRect();
      const visibleTop = cRect.top + headerHeight;
      const bodyHeight = Math.max(0, container.clientHeight - headerHeight);
      const targetRowBottom = visibleTop + (bodyHeight * 2) / 3;
      const delta = rRect.bottom - targetRowBottom;
      return {
        rRect,
        visibleTop,
        visibleBottom: visibleTop + bodyHeight,
        delta,
        alignedTop: Math.max(0, container.scrollTop + delta),
      };
    },
    [masterHeadRef],
  );

  const alignRowInstant = useCallback(
    (stt: string | null): boolean => {
      if (!stt) return false;
      const container = masterScrollRef.current;
      const row = rowRefs.current[stt];
      if (!container || !row) return false;

      const { delta, alignedTop } = measureRowPosition(container, row);
      if (Math.abs(delta) > 2) {
        container.scrollTop = alignedTop;
      }
      return true;
    },
    [masterScrollRef, rowRefs, measureRowPosition],
  );

  const ensureRowVisible = useCallback(
    (stt: string | null, immediateClamp: boolean = false) => {
      clearScheduledScroll();
      if (!stt) return;

      const container = masterScrollRef.current;
      const row = rowRefs.current[stt];
      if (!container || !row) return;

      if (immediateClamp) {
        const { rRect, visibleTop, visibleBottom } = measureRowPosition(
          container,
          row,
        );
        if (rRect.top < visibleTop) {
          container.scrollTop -= visibleTop - rRect.top;
        } else if (rRect.bottom > visibleBottom) {
          container.scrollTop += rRect.bottom - visibleBottom;
        }
      }

      scrollTimerRef.current = window.setTimeout(() => {
        scrollTimerRef.current = null;
        const activeContainer = masterScrollRef.current;
        const activeRow = rowRefs.current[stt];
        if (!activeContainer || !activeRow) return;

        const { delta, alignedTop } = measureRowPosition(
          activeContainer,
          activeRow,
        );
        if (Math.abs(delta) > 2) {
          activeContainer.scrollTo({
            top: alignedTop,
            behavior: "smooth",
          });
        }
      }, 260);
    },
    [clearScheduledScroll, masterScrollRef, rowRefs, measureRowPosition],
  );

  const focusMasterCell = useCallback(
    (stt: string, colIdx?: number) => {
      const row = rowRefs.current[stt];
      if (!row) return;
      const targetCol = colIdx ?? activeColRef.current;
      const td = row.children[targetCol] as HTMLElement | undefined;
      const input =
        td?.querySelector<HTMLInputElement>("input") ||
        row.querySelector<HTMLInputElement>("input");
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
    },
    [rowRefs],
  );

  const handleMasterCellCopy = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>) => {
      const el = e.currentTarget;
      if (el.selectionStart === el.selectionEnd && el.value) {
        e.clipboardData.setData("text/plain", el.value);
        e.preventDefault();
      }
    },
    [],
  );

  const navStateRef = useRef({
    vouchers,
    selectedStt,
    onSelectStt,
  });
  navStateRef.current = { vouchers, selectedStt, onSelectStt };

  const handleMasterCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIdx: number,
      colIdx: number,
    ) => {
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
        const {
          vouchers: list,
          selectedStt: currentStt,
          onSelectStt: selectStt,
        } = navStateRef.current;
        if (list.length === 0) return;
        const nextIdx =
          dir === "down"
            ? Math.min(rowIdx + 1, list.length - 1)
            : Math.max(rowIdx - 1, 0);
        const nextStt = list[nextIdx]?.stt;
        if (!nextStt) return;
        if (nextStt !== currentStt) {
          userSelectedSttRef.current = nextStt;
          selectStt(nextStt);
        }
        focusMasterCell(nextStt, colIdx);
        ensureRowVisible(nextStt, true);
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
          const {
            vouchers: list,
            selectedStt: currentStt,
            onSelectStt: selectStt,
          } = navStateRef.current;
          const nextRowIdx = rowIdx + (forward ? 1 : -1);
          const nextStt = list[nextRowIdx]?.stt;
          if (!nextStt) return;
          if (nextStt !== currentStt) {
            userSelectedSttRef.current = nextStt;
            selectStt(nextStt);
          }
          focusMasterCell(nextStt, forward ? 1 : 6);
          ensureRowVisible(nextStt, true);
        }
      }
    },
    [ensureRowVisible, focusMasterCell],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isModalOpen()) return;
      if (isEditableTarget(document.activeElement)) return;
      if (detailSectionRef.current?.contains(document.activeElement)) return;

      const {
        vouchers: list,
        selectedStt: currentStt,
        onSelectStt: selectStt,
      } = navStateRef.current;

      e.preventDefault();
      if (list.length === 0) return;

      const idx = list.findIndex((v) => v.stt === currentStt);
      let nextIdx: number;
      if (idx === -1) {
        nextIdx = 0;
      } else if (e.key === "ArrowDown") {
        nextIdx = Math.min(idx + 1, list.length - 1);
      } else {
        nextIdx = Math.max(idx - 1, 0);
      }

      const nextStt = list[nextIdx]?.stt;
      if (!nextStt) return;
      if (nextStt !== currentStt) {
        userSelectedSttRef.current = nextStt;
        selectStt(nextStt);
      }
      focusMasterCell(nextStt);
      ensureRowVisible(nextStt, true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [detailSectionRef, ensureRowVisible, focusMasterCell]);

  const handleMasterCellFocus = useCallback(
    (colIdx: number, stt: string, input: HTMLInputElement) => {
      activeColRef.current = colIdx;
      if (selectedStt !== stt) {
        userSelectedSttRef.current = stt;
        onSelectStt(stt);
        ensureRowVisible(stt, false);
      }
      input.select();
      selectAllLater(input);
    },
    [selectedStt, onSelectStt, ensureRowVisible],
  );

  useLayoutEffect(() => {
    if (loading || vouchers.length === 0) {
      hasAlignedRef.current = false;
      return;
    }
    if (!selectedStt) return;

    if (userSelectedSttRef.current === selectedStt) {
      userSelectedSttRef.current = null;
      hasAlignedRef.current = true;
      prevAlignedSttRef.current = selectedStt;
      return;
    }

    if (!hasAlignedRef.current || prevAlignedSttRef.current !== selectedStt) {
      clearScheduledScroll();
      if (alignRowInstant(selectedStt)) {
        hasAlignedRef.current = true;
        prevAlignedSttRef.current = selectedStt;
      } else if (!hasAlignedRef.current) {
        alignRowInstant(vouchers[vouchers.length - 1]?.stt || null);
      }
    }
  }, [selectedStt, vouchers, loading, alignRowInstant, clearScheduledScroll]);

  // Lưu và khôi phục scrollTop khi in (trình duyệt ẩn/hiện print:hidden)
  useEffect(() => {
    let clearTimer: number | null = null;
    const saveScroll = () => {
      if (clearTimer !== null) {
        window.clearTimeout(clearTimer);
        clearTimer = null;
      }
      const container = masterScrollRef.current;
      if (container && container.clientHeight > 0) {
        prePrintScrollTopRef.current = container.scrollTop;
      }
    };

    const restoreScroll = () => {
      const saved = prePrintScrollTopRef.current;
      const applyRestore = () => {
        const container = masterScrollRef.current;
        if (!container || container.clientHeight <= 0) return;
        if (saved !== null) {
          if (Math.abs(container.scrollTop - saved) > 1) {
            container.scrollTop = saved;
          }
        } else if (
          container.scrollTop === 0 &&
          navStateRef.current.selectedStt
        ) {
          alignRowInstant(navStateRef.current.selectedStt);
        }
      };
      applyRestore();
      window.requestAnimationFrame(applyRestore);
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        clearTimer = null;
        prePrintScrollTopRef.current = null;
      }, 150);
    };

    window.addEventListener("beforeprint", saveScroll);
    window.addEventListener("afterprint", restoreScroll);
    const mql =
      typeof window.matchMedia === "function"
        ? window.matchMedia("print")
        : null;
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) saveScroll();
      else restoreScroll();
    };
    mql?.addEventListener?.("change", onMediaChange);

    return () => {
      if (clearTimer !== null) window.clearTimeout(clearTimer);
      window.removeEventListener("beforeprint", saveScroll);
      window.removeEventListener("afterprint", restoreScroll);
      mql?.removeEventListener?.("change", onMediaChange);
    };
  }, [alignRowInstant, masterScrollRef]);

  return {
    userSelectedSttRef,
    ensureRowVisible,
    handleMasterCellCopy,
    handleMasterCellKeyDown,
    handleMasterCellFocus,
  };
}
