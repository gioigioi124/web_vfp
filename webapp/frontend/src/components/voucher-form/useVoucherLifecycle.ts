import { useCallback, useEffect, useRef } from "react";
import { VoucherDetail, VoucherFullDetail, VoucherMode } from "../../types/voucher";
import { DetailGridHandle } from "../DetailGrid";
import { calcLoai2Item } from "../../lib/calc";
import { getTodayDate } from "../../lib/format";
import { isModalOpen } from "../../lib/modalLock";
import {
  buildVoucherSnapshot,
  clampField,
  emptyDetailRow,
  VoucherDraftPayload,
} from "./types";

interface UseVoucherLifecycleParams {
  voucher?: VoucherFullDetail | null;
  voucherStt: string;
  voucherMode: VoucherMode;
  isCreate: boolean;
  isEditable: boolean;
  isSuspended: boolean;
  isReturn: boolean;
  effectiveMaCt: "X1" | "N5";
  fixedTt: "C" | "K";
  apiDbMode: "sales" | "warehouse";
  ngayCt: string;
  maTte: string;
  tyGia: number;
  maXe: string;
  items: VoucherDetail[];
  pickupSoCtTrigger: number;
  setPickupSoCtTrigger: React.Dispatch<React.SetStateAction<number>>;
  pickupPayload?: {
    ma_dt?: string;
    ma_xe?: string;
    ngay_ct?: string;
    items: VoucherDetail[];
  } | null;
  onClearPickupPayload?: () => void;
  pendingDraft: VoucherDraftPayload | null;
  setPendingDraft: React.Dispatch<React.SetStateAction<VoucherDraftPayload | null>>;
  isDirtyRef: React.MutableRefObject<boolean>;
  savedSnapshotRef: React.MutableRefObject<string>;
  itemsLatestRef: React.MutableRefObject<VoucherDetail[]>;
  activeRowIndexRef: React.MutableRefObject<number>;
  maDtInputRef: React.RefObject<HTMLInputElement | null>;
  detailGridRef: React.RefObject<DetailGridHandle | null>;
  maDtValueRef: React.MutableRefObject<string>;
  committedMaDtRef: React.MutableRefObject<string>;
  lastWarnedMaDtRef: React.MutableRefObject<string>;
  tenDtEditedRef: React.MutableRefObject<boolean>;
  userEditedSoCtRef: React.MutableRefObject<boolean>;
  autoSuggestedSoCtRef: React.MutableRefObject<string>;
  forceRefreshSoCtRef: React.MutableRefObject<boolean>;
  pushUndoSnapshot: (snapshot: VoucherDetail[]) => void;
  resetHistory: () => void;
  handleSelectCustomer: (code: string) => Promise<void>;
  setNgayCt: (v: string) => void;
  setSoCt: React.Dispatch<React.SetStateAction<string>>;
  setMaDt: (v: string) => void;
  setMaDtError: (v: string | null) => void;
  setTenDt: React.Dispatch<React.SetStateAction<string>>;
  setOngBa: React.Dispatch<React.SetStateAction<string>>;
  setDiaChi: React.Dispatch<React.SetStateAction<string>>;
  setDienGiai0: (v: string) => void;
  setMaBp: React.Dispatch<React.SetStateAction<string>>;
  setTenBp: React.Dispatch<React.SetStateAction<string>>;
  setMaXe: React.Dispatch<React.SetStateAction<string>>;
  setTenXe: React.Dispatch<React.SetStateAction<string>>;
  setHanTt: React.Dispatch<React.SetStateAction<number>>;
  setTyGia: (v: number) => void;
  setMaTte: (v: string) => void;
  setMaNx: (v: string) => void;
  setTk2: (v: string) => void;
  setTk3: (v: string) => void;
  setThueGtgt: (v: number) => void;
  setLoaiCk: (v: string) => void;
  setMaCt: (v: string) => void;
  setMaDtGtGt: React.Dispatch<React.SetStateAction<string>>;
  setItems: React.Dispatch<React.SetStateAction<VoucherDetail[]>>;
  setActiveRowIndex: React.Dispatch<React.SetStateAction<number>>;
}

/**
 * Đồng bộ dữ liệu chứng từ khi mở sửa, tự động lấy số phiếu, xử lý PickupPayload và khôi phục bản nháp.
 */
export function useVoucherLifecycle(params: UseVoucherLifecycleParams) {
  const {
    voucher,
    voucherStt,
    voucherMode,
    isCreate,
    isEditable,
    isSuspended,
    isReturn,
    effectiveMaCt,
    fixedTt,
    apiDbMode,
    ngayCt,
    maTte,
    tyGia,
    maXe,
    items,
    pickupSoCtTrigger,
    setPickupSoCtTrigger,
    pickupPayload,
    onClearPickupPayload,
    pendingDraft,
    setPendingDraft,
    isDirtyRef,
    savedSnapshotRef,
    itemsLatestRef,
    activeRowIndexRef,
    maDtInputRef,
    detailGridRef,
    maDtValueRef,
    committedMaDtRef,
    lastWarnedMaDtRef,
    tenDtEditedRef,
    userEditedSoCtRef,
    autoSuggestedSoCtRef,
    forceRefreshSoCtRef,
    pushUndoSnapshot,
    resetHistory,
    handleSelectCustomer,
    setNgayCt,
    setSoCt,
    setMaDt,
    setMaDtError,
    setTenDt,
    setOngBa,
    setDiaChi,
    setDienGiai0,
    setMaBp,
    setTenBp,
    setMaXe,
    setTenXe,
    setHanTt,
    setTyGia,
    setMaTte,
    setMaNx,
    setTk2,
    setTk3,
    setThueGtgt,
    setLoaiCk,
    setMaCt,
    setMaDtGtGt,
    setItems,
    setActiveRowIndex,
  } = params;

  const syncedVoucherKeyRef = useRef<string>(
    voucher?.stt ? `${voucher.stt}:${voucher.items?.length ?? 0}` : "",
  );
  const initialFocusedKeyRef = useRef<string>("");
  const pendingFocusLastRowAfterPickupRef = useRef<boolean>(false);
  const pendingRestoreGridFocusRef = useRef<boolean>(false);
  const lastColBeforeSuspendRef = useRef<number | undefined>(undefined);
  const wasSuspendedRef = useRef<boolean>(isSuspended);

  // Đồng bộ toàn bộ dữ liệu phiếu khi mở chế độ Sửa
  useEffect(() => {
    if (isCreate || !voucher?.stt) return;
    const nextKey = `${voucher.stt}:${voucher.items?.length ?? 0}`;
    if (syncedVoucherKeyRef.current === nextKey) return;
    if (
      isDirtyRef.current &&
      syncedVoucherKeyRef.current.startsWith(`${voucher.stt}:`)
    ) {
      return;
    }
    syncedVoucherKeyRef.current = nextKey;

    const cleanDt = (voucher.ma_dt || "").trim().toUpperCase();
    const nextNgayCt = voucher.ngay_ct || getTodayDate();
    const nextSoCt = voucher.so_ct || "";
    const nextDienGiai0 = clampField(voucher.dien_giai0, 128);
    const nextMaXe = voucher.ma_xe || "";
    setNgayCt(nextNgayCt);
    setSoCt(nextSoCt);
    setMaDt(cleanDt);
    maDtValueRef.current = cleanDt;
    committedMaDtRef.current = cleanDt;
    lastWarnedMaDtRef.current = "";
    tenDtEditedRef.current = false;
    setMaDtError(null);
    setTenDt(voucher.ten_dt || "");
    setOngBa(clampField(voucher.ong_ba || voucher.ten_dt, 64));
    setDiaChi(clampField(voucher.dia_chi, 64));
    setDienGiai0(nextDienGiai0);
    setMaBp(voucher.ma_bp || "");
    setTenBp(voucher.ten_bp || "");
    setMaXe(nextMaXe);
    setTenXe(voucher.ten_xe || "");
    setHanTt(voucher.han_tt ?? 30);
    setTyGia(voucher.ty_gia ?? 1.0);
    setMaTte(voucher.ma_tte || "VND");
    setMaNx(voucher.ma_nx || "131");
    setTk2(voucher.tk2 || "1311");
    setTk3(voucher.tk3 || "33311");
    setThueGtgt(voucher.thue_gtgt ?? 0);
    setLoaiCk(voucher.loai_ck || "2");
    const syncedMaCt =
      (voucher.ma_ct || (voucherMode === "return" ? "N5" : "X1"))
        .trim()
        .toUpperCase() === "N5"
        ? "N5"
        : "X1";
    const rowTt: "C" | "K" = syncedMaCt === "N5" ? "K" : "C";
    setMaCt(syncedMaCt);
    setMaDtGtGt(voucher.ma_dtgtgt || "");

    const syncedItems =
      voucher.items && voucher.items.length > 0
        ? voucher.items.map((it) =>
            calcLoai2Item(
              { ...it, gia_tb_tt: rowTt },
              voucher.ty_gia || 1.0,
              "",
              voucher.ma_tte || "VND",
              rowTt,
            ),
          )
        : [emptyDetailRow(rowTt === "K")];
    if (voucher.items && voucher.items.length > 0) {
      setItems(syncedItems);
      setActiveRowIndex(0);
    }

    savedSnapshotRef.current = buildVoucherSnapshot({
      ngayCt: nextNgayCt,
      effectiveSoCt: nextSoCt,
      maDt: cleanDt,
      tenDt: voucher.ten_dt || "",
      includeTenDt: false,
      dienGiai0: nextDienGiai0,
      maXe: nextMaXe,
      items: syncedItems,
    });
    resetHistory();

    if (document.activeElement === maDtInputRef.current) {
      requestAnimationFrame(() => {
        if (document.activeElement === maDtInputRef.current) {
          maDtInputRef.current?.select();
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCreate, voucher, voucherMode, isDirtyRef, savedSnapshotRef, resetHistory]);

  const applyPickupItems = useCallback(
    (
      calculatedItems: VoucherDetail[],
      pickupMaXe: string | undefined,
      strategy: "replace" | "append",
    ) => {
      setItems((prev) => {
        pushUndoSnapshot(prev);
        const nextItems =
          strategy === "append"
            ? [
                ...prev.filter((it) => Boolean(it.ma_vt?.trim())),
                ...calculatedItems,
              ]
            : calculatedItems;
        const safeNext =
          nextItems.length > 0 ? nextItems : [emptyDetailRow(isReturn)];
        setActiveRowIndex(safeNext.length - 1);
        return safeNext;
      });
      pendingFocusLastRowAfterPickupRef.current = true;
      initialFocusedKeyRef.current = isCreate ? "NEW" : voucherStt || "EDIT";
      if (pickupMaXe && (isReturn || !maXe.trim())) {
        setMaXe(pickupMaXe);
        setTenXe("");
      }
    },
    [pushUndoSnapshot, isCreate, isReturn, voucherStt, maXe, setItems, setActiveRowIndex, setMaXe, setTenXe],
  );

  const handleRestoreDraft = useCallback(() => {
    if (!pendingDraft) return;
    pushUndoSnapshot(items);
    if (pendingDraft.ngayCt) setNgayCt(pendingDraft.ngayCt);
    if (pendingDraft.soCt) {
      setSoCt(pendingDraft.soCt);
      if (isCreate) userEditedSoCtRef.current = true;
    }
    if (pendingDraft.maDt !== undefined) {
      const clean = pendingDraft.maDt.trim().toUpperCase();
      setMaDt(clean);
      maDtValueRef.current = clean;
      committedMaDtRef.current = clean;
    }
    if (pendingDraft.tenDt !== undefined) {
      tenDtEditedRef.current = true;
      setTenDt(pendingDraft.tenDt);
    }
    if (pendingDraft.dienGiai0 !== undefined) {
      setDienGiai0(clampField(pendingDraft.dienGiai0, 128));
    }
    if (pendingDraft.maXe !== undefined) {
      setMaXe(pendingDraft.maXe);
      setTenXe("");
    }
    if (Array.isArray(pendingDraft.items) && pendingDraft.items.length > 0) {
      setItems(
        pendingDraft.items.map((it) =>
          calcLoai2Item(
            { ...it, gia_tb_tt: fixedTt },
            tyGia,
            "",
            maTte,
            fixedTt,
          ),
        ),
      );
      setActiveRowIndex(0);
    }
    setPendingDraft(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDraft, pushUndoSnapshot, items, isCreate, fixedTt, tyGia, maTte, setPendingDraft]);

  // Focus vào Mã đối tượng khi mở form
  useEffect(() => {
    if (!isEditable || isSuspended) return;
    if (
      pendingFocusLastRowAfterPickupRef.current ||
      (pickupPayload && pickupPayload.items.length > 0)
    ) {
      return;
    }
    const focusKey = isCreate ? "NEW" : voucherStt;
    if (!focusKey || initialFocusedKeyRef.current === focusKey) return;
    const rafId = window.requestAnimationFrame(() => {
      if (
        isSuspended ||
        isModalOpen() ||
        pendingFocusLastRowAfterPickupRef.current
      )
        return;
      if (maDtInputRef.current) {
        initialFocusedKeyRef.current = focusKey;
        maDtInputRef.current.focus();
        maDtInputRef.current.select();
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isEditable, isSuspended, isCreate, voucherStt, pickupPayload, maDtInputRef]);

  // Reset userEditedSoCtRef khi đổi phiên tạo mới
  useEffect(() => {
    userEditedSoCtRef.current = false;
    if (!isCreate) {
      autoSuggestedSoCtRef.current = "";
    }
  }, [isCreate, effectiveMaCt, apiDbMode, userEditedSoCtRef, autoSuggestedSoCtRef]);

  // Lấy số phiếu gợi ý tiếp theo
  useEffect(() => {
    if (!isCreate) return;
    let cancelled = false;
    const shouldForceRefresh = forceRefreshSoCtRef.current;
    forceRefreshSoCtRef.current = false;
    const fetchNextSoCt = async () => {
      try {
        const res = await fetch(
          `/api/vouchers/next-number?ma_ct=${encodeURIComponent(effectiveMaCt)}&ngay_ct=${encodeURIComponent(ngayCt)}&db_mode=${encodeURIComponent(apiDbMode)}`,
        );
        if (res.ok) {
          const data = await res.json();
          const suggested = data?.data?.so_ct;
          if (!cancelled && suggested) {
            const cleanSuggested = String(suggested).trim().toUpperCase();
            const prevAuto = autoSuggestedSoCtRef.current;
            autoSuggestedSoCtRef.current = cleanSuggested;
            setSoCt((prev) => {
              const p = prev.trim().toUpperCase();
              if (
                shouldForceRefresh ||
                (!userEditedSoCtRef.current && (!p || p === prevAuto))
              ) {
                return suggested;
              }
              return prev;
            });
          }
        }
      } catch {
        // Fallback giữ nguyên nếu offline
      }
    };
    void fetchNextSoCt();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCreate, effectiveMaCt, apiDbMode, ngayCt, pickupSoCtTrigger]);

  // Áp dụng payload từ PickupDialog
  useEffect(() => {
    if (pickupPayload && pickupPayload.items.length > 0) {
      if (isReturn) {
        const pickedNgay = (pickupPayload.ngay_ct || "").trim().slice(0, 10);
        if (pickedNgay && /^\d{4}-\d{2}-\d{2}$/.test(pickedNgay)) {
          if (isCreate) {
            userEditedSoCtRef.current = false;
            forceRefreshSoCtRef.current = true;
            setPickupSoCtTrigger((v) => v + 1);
          }
          setNgayCt(pickedNgay);
        } else if (isCreate) {
          userEditedSoCtRef.current = false;
          forceRefreshSoCtRef.current = true;
          setPickupSoCtTrigger((v) => v + 1);
        }
        const pickedDt = (pickupPayload.ma_dt || "").trim().toUpperCase();
        if (pickedDt) {
          maDtValueRef.current = pickedDt;
          setMaDt(pickedDt);
          committedMaDtRef.current = "";
          void handleSelectCustomer(pickedDt).then(() => {
            if (pickupPayload.ma_xe) {
              setMaXe(pickupPayload.ma_xe);
              setTenXe("");
            }
          });
        }
      }
      const calculatedItems = pickupPayload.items.map((it) =>
        calcLoai2Item(
          { ...it, gia_tb_tt: fixedTt },
          tyGia,
          "",
          maTte,
          fixedTt,
        ),
      );
      applyPickupItems(
        calculatedItems,
        pickupPayload.ma_xe,
        isCreate ? "replace" : "append",
      );
      onClearPickupPayload?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickupPayload, isCreate, isReturn, fixedTt, tyGia, maTte, applyPickupItems, onClearPickupPayload]);

  // Focus xuống dòng cuối cùng sau khi nhận dòng từ PickupDialog
  useEffect(() => {
    if (!pendingFocusLastRowAfterPickupRef.current || items.length === 0) return;
    const lastIdx = items.length - 1;
    const timer = window.setTimeout(() => {
      if (isModalOpen()) return;
      pendingFocusLastRowAfterPickupRef.current = false;
      setActiveRowIndex(lastIdx);
      detailGridRef.current?.focusMaVt(lastIdx);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [items, detailGridRef, setActiveRowIndex]);

  // Khôi phục vị trí ô grid sau khi đóng overlay phiếu kho (F3)
  useEffect(() => {
    if (wasSuspendedRef.current && !isSuspended && pendingRestoreGridFocusRef.current) {
      pendingRestoreGridFocusRef.current = false;
      const targetRow = Math.max(
        0,
        Math.min(activeRowIndexRef.current, itemsLatestRef.current.length - 1),
      );
      const targetCol = lastColBeforeSuspendRef.current;
      const timer = window.setTimeout(() => {
        if (!isModalOpen()) {
          detailGridRef.current?.scheduleFocusCell(targetRow, targetCol);
        }
      }, 20);
      wasSuspendedRef.current = isSuspended;
      return () => window.clearTimeout(timer);
    }
    wasSuspendedRef.current = isSuspended;
  }, [isSuspended, activeRowIndexRef, itemsLatestRef, detailGridRef]);

  return {
    handleRestoreDraft,
    markRestoreGridFocus: (colIdx: number | undefined) => {
      lastColBeforeSuspendRef.current = colIdx;
      pendingRestoreGridFocusRef.current = true;
    },
  };
}
