import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PickupItem, PickupSlip } from "../../types/pickup";
import { getTodayDate } from "../../lib/format";
import { cachedFetch, invalidate, peek, prime } from "../../lib/apiCache";

export function getMonthBounds(dateStr?: string): {
  start: string;
  end: string;
  label: string;
} {
  const base =
    dateStr && /^\d{4}-\d{2}-\d{2}/.test(dateStr.trim())
      ? dateStr.trim().slice(0, 10)
      : getTodayDate();
  const [yStr, mStr] = base.split("-");
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: `${yStr}-${mStr}-01`,
    end: `${yStr}-${mStr}-${String(lastDay).padStart(2, "0")}`,
    label: `${mStr}/${yStr}`,
  };
}

interface UsePickupDataParams {
  isOpen: boolean;
  effectiveMaCt: "X1" | "N5";
  isReturn: boolean;
  maDt?: string;
  ngayCt?: string;
  hiddenStts?: Set<string>;
  optimisticSlip?: { slip: PickupSlip; items: PickupItem[]; version: number } | null;
  refreshTrigger: number;
  focusStt: string | null;
  prevFocusRef: React.MutableRefObject<HTMLElement | null>;
  onAccept: (selectedSlips: PickupSlip[], items: any[], maXe?: string) => void;
  onClose: () => void;
}

/**
 * Nạp danh sách phiếu kho, chi tiết hàng hóa (SWR cache), lọc, chọn và xác nhận lấy hàng.
 */
export function usePickupData({
  isOpen,
  effectiveMaCt,
  isReturn,
  maDt,
  ngayCt,
  hiddenStts,
  optimisticSlip = null,
  refreshTrigger,
  focusStt,
  prevFocusRef,
  onAccept,
  onClose,
}: UsePickupDataParams) {
  const [rawSlips, setRawSlips] = useState<PickupSlip[]>([]);
  const slips = useMemo(
    () =>
      hiddenStts && hiddenStts.size > 0
        ? rawSlips.filter((s) => !hiddenStts.has(s.stt))
        : rawSlips,
    [rawSlips, hiddenStts],
  );
  const [selectedStts, setSelectedStts] = useState<Set<string>>(new Set());
  const [activeStt, setActiveStt] = useState<string | null>(null);
  const [activeItems, setActiveItems] = useState<PickupItem[]>([]);
  const [activeDetailRow, setActiveDetailRow] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [detailVersion, setDetailVersion] = useState(0);
  const [listFetchSeq, setListFetchSeq] = useState(0);
  const listFetchSeqRef = useRef(0);
  const openAtSeqRef = useRef(0);
  const pendingInitialFocusRef = useRef<boolean>(false);

  const monthBounds = useMemo(() => getMonthBounds(ngayCt), [ngayCt]);

  // Cập nhật lạc quan (0ms) khi vừa tạo/sửa phiếu kho từ overlay
  const lastAppliedOptVerRef = useRef<number>(0);
  useEffect(() => {
    if (!optimisticSlip || optimisticSlip.version === lastAppliedOptVerRef.current) {
      return;
    }
    lastAppliedOptVerRef.current = optimisticSlip.version;
    const { slip, items } = optimisticSlip;
    prime(`pickup:detail:${slip.stt}`, { success: true, data: { items } });
    invalidate("pickup:list:");
    setRawSlips((prev) => {
      const idx = prev.findIndex((s) => s.stt === slip.stt);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = slip;
        return next;
      }
      return [slip, ...prev];
    });
    setActiveStt(slip.stt);
    setActiveItems(items);
  }, [optimisticSlip]);

  // Chuyển dòng active khi dòng đang chọn bị ẩn do xóa lạc quan
  useEffect(() => {
    if (!activeStt || !hiddenStts || !hiddenStts.has(activeStt)) return;
    const nextStt = slips[0]?.stt ?? null;
    setActiveStt(nextStt);
    setSelectedStts((prev) => {
      if (!prev.has(activeStt)) return prev;
      const next = new Set(prev);
      next.delete(activeStt);
      return next;
    });
  }, [activeStt, hiddenStts, slips]);

  const loadSlips = useCallback(
    async (preferredStt?: string | null, opts?: { force?: boolean }) => {
      const q = new URLSearchParams();
      q.append("ma_ct", effectiveMaCt);
      if (isReturn) {
        q.append("ngay_ct1", monthBounds.start);
        q.append("ngay_ct2", monthBounds.end);
      } else {
        if (maDt) q.append("ma_dt", maDt);
        if (ngayCt) {
          q.append("ngay_ct1", ngayCt);
          q.append("ngay_ct2", ngayCt);
        }
      }
      const listCacheKey = isReturn
        ? `pickup:list:N5:${monthBounds.start}:${monthBounds.end}`
        : `pickup:list:X1:${maDt || ""}:${ngayCt || ""}`;
      const url = `/api/pickup/list?${q.toString()}`;
      const cached = peek<any>(listCacheKey);
      const hasCached = Boolean(cached?.success && Array.isArray(cached.data?.items));

      if (hasCached) {
        const cachedItems: PickupSlip[] = cached.data.items;
        setRawSlips(cachedItems);
        setActiveStt((prev) => {
          if (preferredStt && cachedItems.some((s) => s.stt === preferredStt)) {
            return preferredStt;
          }
          if (prev && cachedItems.some((s) => s.stt === prev)) {
            return prev;
          }
          return cachedItems.length > 0 ? cachedItems[0].stt : null;
        });
      } else {
        setLoading(true);
      }

      try {
        const data = await cachedFetch<any>(listCacheKey, url, {
          force: opts?.force ?? true,
          ttl: 5_000,
        });
        if (data?.success && data.data?.items) {
          setErrorMsg(null);
          const items: PickupSlip[] = data.data.items;
          setRawSlips(items);
          setActiveStt((prev) => {
            if (preferredStt && items.some((s) => s.stt === preferredStt)) {
              return preferredStt;
            }
            if (prev && items.some((s) => s.stt === prev)) {
              return prev;
            }
            return items.length > 0 ? items[0].stt : null;
          });
          setSelectedStts((prev) => {
            const valid = new Set(items.map((s) => s.stt));
            const next = new Set<string>();
            prev.forEach((s) => {
              if (valid.has(s)) next.add(s);
            });
            return next;
          });
        } else if (!hasCached) {
          setErrorMsg(
            data?.detail?.message ||
              data?.message ||
              `Không tải được danh sách ${isReturn ? "phiếu nhập lại" : "phiếu xuất kho"}.`,
          );
          setRawSlips([]);
          setActiveStt(null);
          setSelectedStts(new Set());
        }
      } catch (e: any) {
        console.error("Error fetching pickup slips", e);
        if (!hasCached) {
          setErrorMsg(
            e?.status
              ? `Không tải được danh sách ${isReturn ? "phiếu nhập lại" : "phiếu xuất kho"} (HTTP ${e.status}).`
              : `Lỗi kết nối khi tải danh sách ${isReturn ? "phiếu nhập lại" : "phiếu xuất kho"}.`,
          );
        }
      } finally {
        setLoading(false);
        setDetailVersion((v) => v + 1);
        listFetchSeqRef.current += 1;
        setListFetchSeq(listFetchSeqRef.current);
      }
    },
    [effectiveMaCt, isReturn, maDt, ngayCt, monthBounds.start, monthBounds.end],
  );

  useEffect(() => {
    setSelectedStts(new Set());
  }, [effectiveMaCt, isOpen]);

  useEffect(() => {
    if (isOpen) {
      openAtSeqRef.current = listFetchSeqRef.current;
      pendingInitialFocusRef.current = true;
      void loadSlips(focusStt, { force: true });
    }
  }, [isOpen, refreshTrigger, loadSlips, focusStt]);

  useEffect(() => {
    if (!isOpen || !activeStt) {
      setActiveItems([]);
      setActiveDetailRow(0);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    const detailKey = `pickup:detail:${activeStt}`;
    const cached = peek<any>(detailKey);
    const hasCached = Boolean(cached?.success && Array.isArray(cached.data?.items));
    if (hasCached) {
      setActiveItems(cached.data.items);
      setActiveDetailRow(0);
    }

    const fetchDetail = async () => {
      if (!hasCached) setLoadingDetail(true);
      try {
        const data = await cachedFetch<any>(
          detailKey,
          `/api/pickup/detail/${encodeURIComponent(activeStt)}`,
          { ttl: 10_000, signal: controller.signal },
        );
        if (!cancelled && data?.success && data.data?.items) {
          setActiveItems(data.data.items);
          setActiveDetailRow(0);
        }
      } catch (e: any) {
        if (cancelled || e?.name === "AbortError") return;
        console.error("Error fetching pickup detail", e);
        if (!hasCached) {
          setErrorMsg(
            e?.status
              ? `Không tải được chi tiết phiếu kho (HTTP ${e.status}).`
              : "Lỗi kết nối khi tải chi tiết phiếu kho.",
          );
        }
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    };
    void fetchDetail();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeStt, detailVersion, isOpen]);

  const filteredSlips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return slips;
    return slips.filter((s) => {
      const hay = `${s.so_ct || ""} ${s.ma_dt || ""} ${s.ten_dt || ""} ${s.dia_chi || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [slips, searchQuery]);

  const toggleSelect = useCallback((stt: string) => {
    setSelectedStts((prev) => {
      const next = new Set(prev);
      if (next.has(stt)) next.delete(stt);
      else next.add(stt);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedStts(new Set(slips.map((s) => s.stt)));
  }, [slips]);

  const deselectAll = useCallback(() => {
    setSelectedStts(new Set());
  }, []);

  const handleAccept = useCallback(async () => {
    if (selectedStts.size === 0) return;
    setLoading(true);
    setErrorMsg(null);
    const selected = slips.filter((s) => selectedStts.has(s.stt));
    const primarySlip = selected.find((s) => s.stt === activeStt) || selected[0];
    const orderedSelected = primarySlip
      ? [primarySlip, ...selected.filter((s) => s.stt !== primarySlip.stt)]
      : selected;
    const acceptMaDt = isReturn
      ? (primarySlip?.ma_dt || maDt || "").trim()
      : maDt;
    const acceptNgayCt = isReturn
      ? primarySlip?.ngay_ct?.slice(0, 10) || ngayCt
      : ngayCt;
    try {
      const res = await fetch("/api/pickup/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stts: Array.from(selectedStts),
          ma_dt: acceptMaDt,
          ngay_ct: acceptNgayCt,
          ma_ct: effectiveMaCt,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.data) {
        const rows = json.data.rows || [];
        if (rows.length > 0) {
          prevFocusRef.current = null;
        }
        onAccept(orderedSelected, rows, json.data.ma_xe || "");
        onClose();
      } else {
        setErrorMsg(
          json?.detail?.message ||
            json?.message ||
            `Không thể lấy dòng hàng từ ${isReturn ? "phiếu nhập lại" : "phiếu xuất kho"}.`,
        );
      }
    } catch (err) {
      console.error("Error accepting pickup slips:", err);
      setErrorMsg(
        `Lỗi kết nối khi lấy dữ liệu ${isReturn ? "phiếu nhập lại" : "phiếu xuất kho"}.`,
      );
    } finally {
      setLoading(false);
    }
  }, [
    selectedStts,
    slips,
    activeStt,
    maDt,
    ngayCt,
    effectiveMaCt,
    isReturn,
    prevFocusRef,
    onAccept,
    onClose,
  ]);

  const activeSlipTotalSheets = useMemo(
    () => activeItems.reduce((sum, it) => sum + (Number(it.so_tam) || 0), 0),
    [activeItems],
  );

  return {
    slips,
    filteredSlips,
    selectedStts,
    activeStt,
    setActiveStt,
    activeItems,
    activeDetailRow,
    setActiveDetailRow,
    loading,
    loadingDetail,
    errorMsg,
    setErrorMsg,
    searchQuery,
    setSearchQuery,
    monthBounds,
    listFetchSeq,
    openAtSeqRef,
    pendingInitialFocusRef,
    activeSlipTotalSheets,
    loadSlips,
    toggleSelect,
    selectAll,
    deselectAll,
    handleAccept,
  };
}
