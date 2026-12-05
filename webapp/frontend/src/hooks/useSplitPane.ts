import { useCallback, useRef, useState } from "react";

export interface UseSplitPaneOptions {
  storageKey: string;
  defaultRatio?: number;
  minRatio?: number;
  maxRatio?: number;
}

function readStoredRatio(
  storageKey: string,
  defaultRatio: number,
  minRatio: number,
  maxRatio: number,
): number {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed >= minRatio && parsed <= maxRatio) {
      return parsed;
    }
  } catch {
    /* ignore storage failures */
  }
  return defaultRatio;
}

function persistRatio(storageKey: string, ratio: number): void {
  try {
    window.localStorage.setItem(storageKey, ratio.toFixed(3));
  } catch {
    /* ignore storage failures */
  }
}

/**
 * Hook quản lý thanh chia tỷ lệ dọc (Master / Detail) có lưu vị trí vào localStorage.
 */
export function useSplitPane({
  storageKey,
  defaultRatio = 0.54,
  minRatio = 0.25,
  maxRatio = 0.8,
}: UseSplitPaneOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [splitRatio, setSplitRatio] = useState<number>(() =>
    readStoredRatio(storageKey, defaultRatio, minRatio, maxRatio),
  );
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  const clampRatio = useCallback(
    (ratio: number) => Math.min(maxRatio, Math.max(minRatio, ratio)),
    [maxRatio, minRatio],
  );

  const resetSplitRatio = useCallback(() => {
    setSplitRatio(defaultRatio);
    persistRatio(storageKey, defaultRatio);
  }, [defaultRatio, storageKey]);

  const handleSplitterPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("button, a, input, select, textarea, [data-no-drag]")) {
        return;
      }
      e.preventDefault();
      const root = containerRef.current;
      if (!root) return;

      setIsDraggingSplit(true);
      const rect = root.getBoundingClientRect();
      const totalH = Math.max(200, rect.height);

      const onMove = (ev: PointerEvent) => {
        setSplitRatio(clampRatio((ev.clientY - rect.top) / totalH));
      };

      const onUp = (ev: PointerEvent) => {
        const finalRatio = clampRatio((ev.clientY - rect.top) / totalH);
        setSplitRatio(finalRatio);
        setIsDraggingSplit(false);
        persistRatio(storageKey, finalRatio);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [clampRatio, storageKey],
  );

  return {
    containerRef,
    splitRatio,
    setSplitRatio,
    isDraggingSplit,
    handleSplitterPointerDown,
    resetSplitRatio,
  };
}
