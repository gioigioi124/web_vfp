import { useCallback, useEffect, useRef, useState } from "react";
import {
  VoucherDetail,
  VoucherFullDetail,
  VoucherHeader,
  VoucherMode,
} from "../types/voucher";
import { isTopModal, useModalLock } from "../lib/modalLock";
import { invalidate, removeKey } from "../lib/apiCache";
import type { DeleteVoucherTarget } from "../components/app/DeleteVoucherModal";
import type { ToastType } from "./useToastNotification";

interface OptimisticDeleteTx {
  rollback: () => void;
  commit: () => void;
}

interface UseVoucherCrudActionsParams {
  sttParam?: string;
  voucherMode: VoucherMode;
  apiDbMode: "sales" | "warehouse";
  vouchers: VoucherHeader[];
  selectedStt: string | null;
  activeVoucher: VoucherFullDetail | null;
  currentSelectedVoucher: VoucherHeader | null;
  listDetail: VoucherDetail[];
  marked: Set<string>;
  setMarked: React.Dispatch<React.SetStateAction<Set<string>>>;
  pendingClearMarkedRef: React.MutableRefObject<boolean>;
  setInheritedData: React.Dispatch<
    React.SetStateAction<Partial<VoucherFullDetail> | null>
  >;
  navToNew: () => void;
  navToDetail: (stt: string) => void;
  navToList: () => void;
  handleOpenPrint: (
    sttOrStts: string | string[],
    options?: { inGia?: "1" | "0"; copies?: number; mode?: "direct" | "preview" },
  ) => void;
  optimisticDeleteVoucher: (stt: string) => OptimisticDeleteTx;
  setPickupHiddenStts: React.Dispatch<React.SetStateAction<Set<string>>>;
  setPickupFocusStt: React.Dispatch<React.SetStateAction<string | null>>;
  setPickupRefreshTrigger: React.Dispatch<React.SetStateAction<number>>;
  showToast: (message: string, type?: ToastType) => void;
}

/**
 * Quản lý các hành động CRUD/Copy/Print/Delete (kèm Delete Modal và optimistic rollback).
 */
export function useVoucherCrudActions({
  sttParam,
  voucherMode,
  apiDbMode,
  vouchers,
  selectedStt,
  activeVoucher,
  currentSelectedVoucher,
  listDetail,
  marked,
  setMarked,
  pendingClearMarkedRef,
  setInheritedData,
  navToNew,
  navToDetail,
  navToList,
  handleOpenPrint,
  optimisticDeleteVoucher,
  setPickupHiddenStts,
  setPickupFocusStt,
  setPickupRefreshTrigger,
  showToast,
}: UseVoucherCrudActionsParams) {
  const [deleteTarget, setDeleteTarget] = useState<DeleteVoucherTarget | null>(
    null,
  );
  const deleteDialogRef = useRef<HTMLDivElement | null>(null);
  useModalLock(!!deleteTarget, deleteDialogRef);

  const handleActionNew = useCallback(() => {
    const defaultMaCt = voucherMode === "return" ? "N5" : "X1";
    if (currentSelectedVoucher) {
      setInheritedData({
        ma_dt: currentSelectedVoucher.ma_dt,
        ten_dt: currentSelectedVoucher.ten_dt,
        dia_chi: currentSelectedVoucher.dia_chi,
        ong_ba: currentSelectedVoucher.ong_ba,
        dien_giai0: currentSelectedVoucher.dien_giai0,
        ma_xe: currentSelectedVoucher.ma_xe,
        ten_xe: currentSelectedVoucher.ten_xe,
        ma_bp: currentSelectedVoucher.ma_bp,
        ten_bp: currentSelectedVoucher.ten_bp,
        ma_ct:
          voucherMode === "return"
            ? "N5"
            : currentSelectedVoucher.ma_ct || defaultMaCt,
      });
    } else {
      setInheritedData(null);
    }
    navToNew();
  }, [voucherMode, currentSelectedVoucher, setInheritedData, navToNew]);

  const handleActionCopy = useCallback(() => {
    if (activeVoucher) {
      setInheritedData({
        ...activeVoucher,
        stt: undefined,
        so_ct: undefined,
        items: activeVoucher.items.map((it) => ({
          ...it,
          stt: undefined,
          stt0: undefined,
        })),
      });
      navToNew();
      showToast(
        `Đã sao chép nội dung chứng từ số ${activeVoucher.so_ct || activeVoucher.stt}.`,
        "success",
      );
    } else if (currentSelectedVoucher) {
      setInheritedData({
        ...currentSelectedVoucher,
        stt: undefined,
        so_ct: undefined,
        items: listDetail.map((it) => ({
          ...it,
          stt: undefined,
          stt0: undefined,
        })),
      });
      navToNew();
      showToast(
        `Đã sao chép nội dung chứng từ số ${currentSelectedVoucher.so_ct || currentSelectedVoucher.stt}.`,
        "success",
      );
    } else {
      showToast("Chưa chọn chứng từ để sao chép.", "warning");
    }
  }, [activeVoucher, currentSelectedVoucher, listDetail, setInheritedData, navToNew, showToast]);

  const handleActionEdit = useCallback(() => {
    if (selectedStt) {
      navToDetail(selectedStt);
    } else {
      showToast("Chưa chọn chứng từ để sửa.", "warning");
    }
  }, [selectedStt, navToDetail, showToast]);

  const handleActionDelete = useCallback(() => {
    if (currentSelectedVoucher) {
      setDeleteTarget({
        stt: currentSelectedVoucher.stt,
        so_ct: currentSelectedVoucher.so_ct,
        ma_dt: currentSelectedVoucher.ma_dt,
        ten_dt: currentSelectedVoucher.ten_dt,
        ngay_ct: currentSelectedVoucher.ngay_ct,
        dbMode: apiDbMode,
        fromPickup: false,
      });
    } else {
      showToast("Chưa chọn chứng từ để xóa.", "warning");
    }
  }, [currentSelectedVoucher, apiDbMode, showToast]);

  const handleActionPrint = useCallback(
    (options?: {
      inGia?: "1" | "0";
      copies?: number;
      mode?: "direct" | "preview";
    }) => {
      const usedMarked = !sttParam && marked.size > 0;
      const targets = usedMarked
        ? [
            ...vouchers.filter((v) => marked.has(v.stt)).map((v) => v.stt),
            ...Array.from(marked).filter(
              (s) => !vouchers.some((v) => v.stt === s),
            ),
          ]
        : activeVoucher
          ? [activeVoucher.stt]
          : selectedStt
            ? [selectedStt]
            : [];
      if (targets.length > 0) {
        pendingClearMarkedRef.current = usedMarked;
        handleOpenPrint(targets, options);
      } else {
        showToast("Chưa chọn chứng từ để in.", "warning");
      }
    },
    [sttParam, marked, vouchers, activeVoucher, selectedStt, pendingClearMarkedRef, handleOpenPrint, showToast],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);

    if (target.fromPickup) {
      setPickupHiddenStts((prev) => {
        const next = new Set(prev);
        next.add(target.stt);
        return next;
      });
      setPickupFocusStt(null);
      showToast(
        `Đã xóa phiếu xuất kho số ${target.so_ct || target.stt}.`,
        "success",
      );

      try {
        const res = await fetch(
          `/api/vouchers/${encodeURIComponent(target.stt)}?user_name=KTCN3&db_mode=${encodeURIComponent(target.dbMode)}`,
          { method: "DELETE" },
        );
        const data = await res.json();
        if (!res.ok || !data.success) {
          setPickupHiddenStts((prev) => {
            const next = new Set(prev);
            next.delete(target.stt);
            return next;
          });
          showToast(
            `Không thể xóa phiếu kho ${target.so_ct || target.stt}: ${data?.detail?.message || data?.message || "Lỗi máy chủ."}`,
            "error",
          );
          return;
        }
        invalidate("pickup:list:");
        removeKey(`pickup:detail:${target.stt}`);
        removeKey(`voucher:warehouse:${target.stt}`);
        setPickupRefreshTrigger((prev) => prev + 1);
        setPickupHiddenStts((prev) => {
          if (!prev.has(target.stt)) return prev;
          const next = new Set(prev);
          next.delete(target.stt);
          return next;
        });
      } catch (err: any) {
        setPickupHiddenStts((prev) => {
          const next = new Set(prev);
          next.delete(target.stt);
          return next;
        });
        showToast(
          `Lỗi kết nối khi xóa phiếu kho ${target.so_ct || target.stt}: ${err.message}`,
          "error",
        );
      }
      return;
    }

    const wasMarked = marked.has(target.stt);
    if (wasMarked) {
      setMarked((prev) => {
        const next = new Set(prev);
        next.delete(target.stt);
        return next;
      });
    }
    const tx = optimisticDeleteVoucher(target.stt);
    if (sttParam) {
      navToList();
    }
    showToast(
      `Đã xóa chứng từ số ${target.so_ct || target.stt}.`,
      "success",
    );

    try {
      const res = await fetch(
        `/api/vouchers/${encodeURIComponent(target.stt)}?user_name=KTCN3&db_mode=${encodeURIComponent(target.dbMode)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        tx.rollback();
        if (wasMarked) {
          setMarked((prev) => {
            const next = new Set(prev);
            next.add(target.stt);
            return next;
          });
        }
        showToast(
          `Không thể xóa chứng từ ${target.so_ct || target.stt}: ${data?.detail?.message || data?.message || "Lỗi máy chủ."}`,
          "error",
        );
        return;
      }
      tx.commit();
    } catch (err: any) {
      tx.rollback();
      if (wasMarked) {
        setMarked((prev) => {
          const next = new Set(prev);
          next.add(target.stt);
          return next;
        });
      }
      showToast(
        `Lỗi kết nối khi xóa chứng từ ${target.so_ct || target.stt}: ${err.message}`,
        "error",
      );
    }
  }, [
    deleteTarget,
    marked,
    optimisticDeleteVoucher,
    sttParam,
    navToList,
    setMarked,
    setPickupFocusStt,
    setPickupHiddenStts,
    setPickupRefreshTrigger,
    showToast,
  ]);

  const handleConfirmDeleteRef = useRef(handleConfirmDelete);
  handleConfirmDeleteRef.current = handleConfirmDelete;

  useEffect(() => {
    if (!deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(deleteDialogRef)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setDeleteTarget(null);
      } else if (e.key === "F8" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        void handleConfirmDeleteRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [deleteTarget]);

  return {
    deleteTarget,
    setDeleteTarget,
    deleteDialogRef,
    handleActionNew,
    handleActionCopy,
    handleActionEdit,
    handleActionDelete,
    handleActionPrint,
    handleConfirmDelete,
  };
}
