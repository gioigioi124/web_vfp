import { useCallback, useEffect, useRef } from "react";
import { PickupItem, PickupSlip } from "../../types/pickup";
import { canModalHandleEscape, isTopModal, useModalLock } from "../../lib/modalLock";
import { arrowDir } from "../ui/excelCell";

interface UsePickupHotkeysParams {
  isOpen: boolean;
  isSuspended: boolean;
  loading: boolean;
  slips: PickupSlip[];
  filteredSlips: PickupSlip[];
  activeStt: string | null;
  setActiveStt: React.Dispatch<React.SetStateAction<string | null>>;
  activeItems: PickupItem[];
  setActiveDetailRow: React.Dispatch<React.SetStateAction<number>>;
  selectedStts: Set<string>;
  focusStt: string | null;
  listFetchSeq: number;
  openAtSeqRef: React.MutableRefObject<number>;
  pendingInitialFocusRef: React.MutableRefObject<boolean>;
  prevFocusRef: React.MutableRefObject<HTMLElement | null>;
  containerRef: React.RefObject<HTMLDivElement>;
  cancelBtnRef: React.RefObject<HTMLButtonElement>;
  masterScrollRef: React.RefObject<HTMLDivElement>;
  masterHeadRef: React.RefObject<HTMLTableSectionElement>;
  masterRowRefs: React.MutableRefObject<Record<string, HTMLTableRowElement | null>>;
  masterActiveColRef: React.MutableRefObject<number>;
  detailSectionRef: React.RefObject<HTMLElement>;
  detailScrollRef: React.RefObject<HTMLDivElement>;
  detailHeadRef: React.RefObject<HTMLTableSectionElement>;
  detailRowRefs: React.MutableRefObject<Record<number, HTMLTableRowElement | null>>;
  selectAll: () => void;
  deselectAll: () => void;
  toggleSelect: (stt: string) => void;
  handleAccept: () => Promise<void>;
  onClose: () => void;
  onCreateWarehouseSlip?: () => void;
  onEditWarehouseSlip?: (
    stt: string,
    preview?: { slip?: PickupSlip; items?: PickupItem[] },
  ) => void;
  onDeleteWarehouseSlip?: (slip: PickupSlip) => void;
}

/**
 * Quản lý modal lock, khôi phục focus, cuộn/điều hướng 2 bảng Excel và VFP hotkeys trong PickupDialog.
 */
export function usePickupHotkeys({
  isOpen,
  isSuspended,
  loading,
  slips,
  filteredSlips,
  activeStt,
  setActiveStt,
  activeItems,
  setActiveDetailRow,
  selectedStts,
  focusStt,
  listFetchSeq,
  openAtSeqRef,
  pendingInitialFocusRef,
  prevFocusRef,
  containerRef,
  cancelBtnRef,
  masterScrollRef,
  masterHeadRef,
  masterRowRefs,
  masterActiveColRef,
  detailSectionRef,
  detailScrollRef,
  detailHeadRef,
  detailRowRefs,
  selectAll,
  deselectAll,
  toggleSelect,
  handleAccept,
  onClose,
  onCreateWarehouseSlip,
  onEditWarehouseSlip,
  onDeleteWarehouseSlip,
}: UsePickupHotkeysParams) {
  const prevIsOpenRef = useRef<boolean>(false);

  if (isOpen && !prevIsOpenRef.current) {
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      active !== document.body &&
      !containerRef.current?.contains(active)
    ) {
      prevFocusRef.current = active;
    }
  }

  useEffect(() => {
    if (isOpen) {
      prevIsOpenRef.current = true;
      return;
    }
    if (prevIsOpenRef.current) {
      prevIsOpenRef.current = false;
      const target = prevFocusRef.current;
      prevFocusRef.current = null;
      if (target && target.isConnected) {
        const restore = () => target.focus({ preventScroll: true });
        restore();
        window.setTimeout(restore, 0);
      }
    }
  }, [isOpen, prevFocusRef]);

  useModalLock(isOpen && !isSuspended, containerRef);

  const ensureRowVisible = useCallback(
    (
      container: HTMLDivElement | null,
      thead: HTMLTableSectionElement | null,
      row: HTMLTableRowElement | null,
    ) => {
      if (!container || !row) return;
      const headerHeight = thead ? thead.getBoundingClientRect().height : 0;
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
    [],
  );

  const focusMasterCell = useCallback(
    (stt: string | null, colIdx?: number) => {
      if (!stt) return;
      const row = masterRowRefs.current[stt];
      if (!row) return;
      const targetCol = colIdx ?? masterActiveColRef.current;
      const td = row.children[targetCol] as HTMLElement | undefined;
      const input =
        td?.querySelector<HTMLInputElement>("input.grid-cell-input") ||
        row.querySelector<HTMLInputElement>("input.grid-cell-input");
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
      ensureRowVisible(masterScrollRef.current, masterHeadRef.current, row);
    },
    [ensureRowVisible, masterActiveColRef, masterHeadRef, masterRowRefs, masterScrollRef],
  );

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

  // Khi đóng overlay phiếu kho -> trả focus về bảng Master
  const prevSuspendedRef = useRef<boolean>(false);
  useEffect(() => {
    if (prevSuspendedRef.current && !isSuspended && isOpen && !loading) {
      const targetStt = focusStt || activeStt || slips[0]?.stt;
      const timer = window.setTimeout(() => {
        if (targetStt) {
          focusMasterCell(targetStt, masterActiveColRef.current);
        } else {
          cancelBtnRef.current?.focus({ preventScroll: true });
        }
      }, 20);
      prevSuspendedRef.current = isSuspended;
      return () => window.clearTimeout(timer);
    }
    prevSuspendedRef.current = isSuspended;
  }, [
    isSuspended,
    isOpen,
    loading,
    focusStt,
    activeStt,
    slips,
    focusMasterCell,
    masterActiveColRef,
    cancelBtnRef,
  ]);

  // Focus ô đầu tiên khi nạp xong danh sách lần đầu
  useEffect(() => {
    if (!isOpen || loading) return;
    if (listFetchSeq <= openAtSeqRef.current) return;
    if (slips.length === 0) {
      pendingInitialFocusRef.current = false;
      const timer = window.setTimeout(() => {
        cancelBtnRef.current?.focus({ preventScroll: true });
      }, 20);
      return () => window.clearTimeout(timer);
    }
    if (!pendingInitialFocusRef.current) return;
    pendingInitialFocusRef.current = false;
    const firstStt = activeStt || slips[0]?.stt;
    const timer = window.setTimeout(() => {
      if (firstStt) focusMasterCell(firstStt, masterActiveColRef.current);
    }, 20);
    return () => window.clearTimeout(timer);
  }, [
    isOpen,
    loading,
    listFetchSeq,
    slips,
    activeStt,
    focusMasterCell,
    openAtSeqRef,
    pendingInitialFocusRef,
    cancelBtnRef,
    masterActiveColRef,
  ]);

  useEffect(() => {
    if (!activeStt) return;
    ensureRowVisible(
      masterScrollRef.current,
      masterHeadRef.current,
      masterRowRefs.current[activeStt] ?? null,
    );
  }, [activeStt, slips, ensureRowVisible, masterScrollRef, masterHeadRef, masterRowRefs]);

  const handleMasterCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIdx: number,
      colIdx: number,
    ) => {
      const dir = arrowDir(e.key);
      if (dir === "up" || dir === "down") {
        e.preventDefault();
        e.stopPropagation();
        if (filteredSlips.length === 0) return;
        const nextIdx =
          dir === "down"
            ? Math.min(rowIdx + 1, filteredSlips.length - 1)
            : Math.max(rowIdx - 1, 0);
        const nextStt = filteredSlips[nextIdx]?.stt;
        if (!nextStt) return;
        setActiveStt(nextStt);
        focusMasterCell(nextStt, colIdx);
        return;
      }

      if (dir === "left" || dir === "right" || e.key === "Tab") {
        const el = e.currentTarget;
        const tr = el.closest("tr");
        if (!tr) return;
        const rowInputs = Array.from(
          tr.querySelectorAll<HTMLInputElement>("input.grid-cell-input"),
        );
        const idx = rowInputs.indexOf(el);
        if (idx < 0) return;
        const forward = dir === "right" || (e.key === "Tab" && !e.shiftKey);
        const targetIdx = forward ? idx + 1 : idx - 1;
        if (dir === "left" || dir === "right") {
          e.preventDefault();
          e.stopPropagation();
          if (targetIdx >= 0 && targetIdx < rowInputs.length) {
            rowInputs[targetIdx].focus({ preventScroll: true });
            rowInputs[targetIdx].select();
          }
          return;
        }
        if (targetIdx >= 0 && targetIdx < rowInputs.length) {
          e.preventDefault();
          e.stopPropagation();
          rowInputs[targetIdx].focus({ preventScroll: true });
          rowInputs[targetIdx].select();
        } else {
          const nextRowIdx = rowIdx + (forward ? 1 : -1);
          const nextStt = filteredSlips[nextRowIdx]?.stt;
          if (nextStt) {
            e.preventDefault();
            e.stopPropagation();
            setActiveStt(nextStt);
            focusMasterCell(nextStt, forward ? 1 : 5);
          }
        }
      }
    },
    [filteredSlips, focusMasterCell, setActiveStt],
  );

  const handleDetailCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIdx: number,
      colIdx: number,
    ) => {
      const dir = arrowDir(e.key);
      if (dir === "up" || dir === "down") {
        e.preventDefault();
        e.stopPropagation();
        if (activeItems.length === 0) return;
        const nextIdx =
          dir === "down"
            ? Math.min(rowIdx + 1, activeItems.length - 1)
            : Math.max(rowIdx - 1, 0);
        setActiveDetailRow(nextIdx);
        const targetRow = detailRowRefs.current[nextIdx];
        const td = targetRow?.children[colIdx] as HTMLElement | undefined;
        const targetInput =
          td?.querySelector<HTMLInputElement>("input.grid-cell-input");
        if (targetInput && targetRow) {
          targetInput.focus({ preventScroll: true });
          targetInput.select();
          ensureRowVisible(
            detailScrollRef.current,
            detailHeadRef.current,
            targetRow,
          );
        }
        return;
      }

      if (dir === "left" || dir === "right" || e.key === "Tab") {
        const el = e.currentTarget;
        const tr = el.closest("tr");
        if (!tr) return;
        const rowInputs = Array.from(
          tr.querySelectorAll<HTMLInputElement>("input.grid-cell-input"),
        );
        const idx = rowInputs.indexOf(el);
        if (idx < 0) return;
        const forward = dir === "right" || (e.key === "Tab" && !e.shiftKey);
        const targetIdx = forward ? idx + 1 : idx - 1;
        if (dir === "left" || dir === "right") {
          e.preventDefault();
          e.stopPropagation();
          if (targetIdx >= 0 && targetIdx < rowInputs.length) {
            rowInputs[targetIdx].focus({ preventScroll: true });
            rowInputs[targetIdx].select();
          }
          return;
        }
        if (targetIdx >= 0 && targetIdx < rowInputs.length) {
          e.preventDefault();
          e.stopPropagation();
          rowInputs[targetIdx].focus({ preventScroll: true });
          rowInputs[targetIdx].select();
        } else {
          const nextRowIdx = rowIdx + (forward ? 1 : -1);
          const nextRow = detailRowRefs.current[nextRowIdx];
          if (nextRow) {
            e.preventDefault();
            e.stopPropagation();
            setActiveDetailRow(nextRowIdx);
            const inputs = Array.from(
              nextRow.querySelectorAll<HTMLInputElement>("input.grid-cell-input"),
            );
            const wrapInput = forward ? inputs[0] : inputs[inputs.length - 1];
            if (wrapInput) {
              wrapInput.focus({ preventScroll: true });
              wrapInput.select();
              ensureRowVisible(
                detailScrollRef.current,
                detailHeadRef.current,
                nextRow,
              );
            }
          }
        }
      }
    },
    [
      activeItems.length,
      detailHeadRef,
      detailRowRefs,
      detailScrollRef,
      ensureRowVisible,
      setActiveDetailRow,
    ],
  );

  useEffect(() => {
    if (!isOpen || isSuspended) return;
    const isTypingTarget = (el: Element | null): boolean => {
      if (!el) return false;
      if (el instanceof HTMLInputElement) {
        if (el.readOnly) return false;
        const t = (el.getAttribute("type") || "text").toLowerCase();
        return t !== "checkbox" && t !== "radio" && t !== "button";
      }
      if (el instanceof HTMLTextAreaElement) return !el.readOnly;
      return el instanceof HTMLSelectElement;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(containerRef)) return;
      const activeEl = document.activeElement;
      const typing = isTypingTarget(activeEl);
      const inCheckbox =
        activeEl instanceof HTMLInputElement &&
        (activeEl.getAttribute("type") || "").toLowerCase() === "checkbox";
      const inButton = activeEl instanceof HTMLButtonElement;
      const ctrl = e.ctrlKey || e.metaKey;

      if (e.key === "F2" && !ctrl && !e.altKey && !e.shiftKey) {
        if (onCreateWarehouseSlip) {
          e.preventDefault();
          e.stopPropagation();
          onCreateWarehouseSlip();
        }
        return;
      }

      if (e.key === "F3" && !ctrl && !e.altKey && !e.shiftKey) {
        if (onEditWarehouseSlip && activeStt) {
          e.preventDefault();
          e.stopPropagation();
          const activeSlip = slips.find((s) => s.stt === activeStt);
          onEditWarehouseSlip(activeStt, {
            slip: activeSlip,
            items: activeItems,
          });
        }
        return;
      }

      if (e.key === "F8" && !ctrl && !e.altKey && !e.shiftKey) {
        if (onDeleteWarehouseSlip && activeStt) {
          const activeSlip = slips.find((s) => s.stt === activeStt);
          if (activeSlip) {
            e.preventDefault();
            e.stopPropagation();
            onDeleteWarehouseSlip(activeSlip);
          }
        }
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        if (typing || ctrl || e.altKey || e.shiftKey) return;
        if (detailSectionRef.current?.contains(activeEl)) return;
        e.preventDefault();
        if (filteredSlips.length === 0) return;
        const idx = filteredSlips.findIndex((s) => s.stt === activeStt);
        const nextIdx =
          idx === -1
            ? 0
            : e.key === "ArrowDown"
              ? Math.min(idx + 1, filteredSlips.length - 1)
              : Math.max(idx - 1, 0);
        const nextStt = filteredSlips[nextIdx]?.stt;
        if (!nextStt) return;
        setActiveStt(nextStt);
        focusMasterCell(nextStt);
        return;
      }

      if (ctrl && e.key.toLowerCase() === "a") {
        if (typing) return;
        e.preventDefault();
        selectAll();
      } else if (ctrl && e.key.toLowerCase() === "u") {
        if (typing) return;
        e.preventDefault();
        deselectAll();
      } else if (ctrl && e.key === "Home") {
        e.preventDefault();
        if (filteredSlips.length > 0) {
          setActiveStt(filteredSlips[0].stt);
          focusMasterCell(filteredSlips[0].stt);
        }
      } else if (ctrl && e.key === "End") {
        e.preventDefault();
        if (filteredSlips.length > 0) {
          const lastStt = filteredSlips[filteredSlips.length - 1].stt;
          setActiveStt(lastStt);
          focusMasterCell(lastStt);
        }
      } else if (e.key === " ") {
        if (typing || inCheckbox || inButton) return;
        e.preventDefault();
        if (!activeStt) return;
        const wasSelected = selectedStts.has(activeStt);
        toggleSelect(activeStt);
        if (!wasSelected) {
          const curIdx = filteredSlips.findIndex((s) => s.stt === activeStt);
          if (curIdx !== -1) {
            const nextUnselected = filteredSlips.find(
              (s, idx) => idx > curIdx && !selectedStts.has(s.stt),
            );
            if (nextUnselected) {
              setActiveStt(nextUnselected.stt);
              focusMasterCell(nextUnselected.stt);
            }
          }
        }
      } else if (e.key === "Enter") {
        if (typing || inButton) return;
        e.preventDefault();
        if (selectedStts.size > 0) void handleAccept();
      } else if (e.key === "Escape") {
        if (!canModalHandleEscape(containerRef)) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    isOpen,
    isSuspended,
    slips,
    filteredSlips,
    activeStt,
    activeItems,
    selectedStts,
    selectAll,
    deselectAll,
    toggleSelect,
    focusMasterCell,
    handleAccept,
    onClose,
    onCreateWarehouseSlip,
    onEditWarehouseSlip,
    onDeleteWarehouseSlip,
    containerRef,
    detailSectionRef,
    setActiveStt,
  ]);

  return {
    handleCellCopy,
    handleMasterCellKeyDown,
    handleDetailCellKeyDown,
  };
}
