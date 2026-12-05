import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { VoucherFullDetail, VoucherDetail } from "../types/voucher";
import { DetailGrid, DetailGridHandle } from "./DetailGrid";
import { getTodayDate } from "../lib/format";
import { fetchPrice } from "../lib/lookups";
import { initCustomerIndex } from "../lib/customerIndex";
import { initProductIndex } from "../lib/productIndex";
import { initCatalogCache } from "../lib/catalogCache";
import { calcLoai2Item, calcVoucherTotals } from "../lib/calc";
import { isTopModal, useModalLock } from "../lib/modalLock";
import {
  clampField,
  CURRENT_USER,
  DebtDialogState,
  DebtInfoSummary,
  emptyDetailRow,
  InvalidVoucherField,
  VoucherFormProps,
} from "./voucher-form/types";
import { useVoucherHistory } from "./voucher-form/useVoucherHistory";
import { useVoucherDraft } from "./voucher-form/useVoucherDraft";
import { useVoucherShortcuts } from "./voucher-form/useVoucherShortcuts";
import { useWarehouseOverlaySync } from "./voucher-form/useWarehouseOverlaySync";
import { useVoucherCustomer } from "./voucher-form/useVoucherCustomer";
import { useVoucherSave } from "./voucher-form/useVoucherSave";
import { useVoucherPriceCalc } from "./voucher-form/useVoucherPriceCalc";
import { useVoucherLifecycle } from "./voucher-form/useVoucherLifecycle";
import { VoucherFormHeaderBar } from "./voucher-form/VoucherFormHeaderBar";
import { VoucherMasterSection } from "./voucher-form/VoucherMasterSection";
import { VoucherGridToolbar } from "./voucher-form/VoucherGridToolbar";
import { VoucherFormFooter } from "./voucher-form/VoucherFormFooter";
import { VoucherFormModals } from "./voucher-form/VoucherFormModals";

export const VoucherForm: React.FC<VoucherFormProps> = ({
  stt: sttProp,
  voucher,
  mode = voucher?.stt || sttProp ? "S" : "M",
  voucherMode = "sales",
  maCt: maCtProp,
  isSuspended = false,
  initialInherited,
  suggestedSoCt,
  onBack,
  onPrint,
  onViewDebt,
  onViewDebtReconciliation,
  onOpenPickup,
  onOpenWarehouseSlip,
  onSaveSuccess,
  pickupPayload,
  onClearPickupPayload,
  warehouseSyncPayload,
  onClearWarehouseSyncPayload,
}) => {
  const isWarehouse = voucherMode === "warehouse";
  const apiDbMode: "sales" | "warehouse" = isWarehouse ? "warehouse" : "sales";
  const resolvedInitialMaCt: "X1" | "N5" =
    (
      maCtProp ||
      voucher?.ma_ct ||
      initialInherited?.ma_ct ||
      (voucherMode === "return" ? "N5" : "X1")
    )
      .trim()
      .toUpperCase() === "N5"
      ? "N5"
      : "X1";
  const isCreate = mode === "M";
  const isEdit = mode === "S";
  const isEditable = isCreate || isEdit;
  const voucherStt = voucher?.stt || sttProp || "";
  const voucherCreator = isCreate
    ? CURRENT_USER
    : (voucher?.user_name || "").trim();
  const isDifferentCreator =
    isEditable &&
    !isCreate &&
    Boolean(voucher) &&
    voucherCreator.toUpperCase() !== CURRENT_USER;

  // Refs for sequential focus & Enter navigation
  const ngayCtInputRef = useRef<HTMLInputElement | null>(null);
  const soCtInputRef = useRef<HTMLInputElement | null>(null);
  const maDtInputRef = useRef<HTMLInputElement | null>(null);
  const tenDtInputRef = useRef<HTMLInputElement | null>(null);
  const dienGiaiInputRef = useRef<HTMLInputElement | null>(null);
  const maXeInputRef = useRef<HTMLInputElement | null>(null);
  const pickupBtnRef = useRef<HTMLButtonElement | null>(null);
  const firstMaVtRef = useRef<HTMLInputElement | null>(null);
  const detailGridRef = useRef<DetailGridHandle | null>(null);
  const initialSuggested = isCreate
    ? (suggestedSoCt || "").trim().toUpperCase()
    : "";
  const autoSuggestedSoCtRef = useRef<string>(initialSuggested);
  const userEditedSoCtRef = useRef<boolean>(false);
  const forceRefreshSoCtRef = useRef<boolean>(false);
  const [pickupSoCtTrigger, setPickupSoCtTrigger] = useState<number>(0);

  // Header State
  const [ngayCt, setNgayCt] = useState<string>(
    voucher?.ngay_ct || initialInherited?.ngay_ct || getTodayDate(),
  );
  const [soCt, setSoCt] = useState<string>(
    isCreate
      ? initialSuggested
      : voucher?.so_ct || initialInherited?.so_ct || "",
  );
  const [maDt, setMaDt] = useState<string>(
    voucher?.ma_dt || initialInherited?.ma_dt || "",
  );
  const [tenDt, setTenDt] = useState<string>(
    voucher?.ten_dt || initialInherited?.ten_dt || "",
  );
  const [ongBa, setOngBa] = useState<string>(
    clampField(
      voucher?.ong_ba ||
        initialInherited?.ong_ba ||
        voucher?.ten_dt ||
        initialInherited?.ten_dt,
      64,
    ),
  );
  const [diaChi, setDiaChi] = useState<string>(
    clampField(voucher?.dia_chi || initialInherited?.dia_chi, 64),
  );
  const [dienGiai0, setDienGiai0] = useState<string>(
    clampField(
      voucher?.dien_giai0 ??
        initialInherited?.dien_giai0 ??
        (isWarehouse
          ? resolvedInitialMaCt === "N5"
            ? "nhập lại"
            : "xuất bán"
          : resolvedInitialMaCt === "N5"
            ? "Hàng bán bị trả lại"
            : "Mua hàng"),
      128,
    ),
  );
  const [maBp, setMaBp] = useState<string>(
    voucher?.ma_bp || initialInherited?.ma_bp || "",
  );
  const [tenBp, setTenBp] = useState<string>(
    voucher?.ten_bp || initialInherited?.ten_bp || "",
  );
  const [maXe, setMaXe] = useState<string>(
    voucher?.ma_xe || initialInherited?.ma_xe || "",
  );
  const [tenXe, setTenXe] = useState<string>(
    voucher?.ten_xe || initialInherited?.ten_xe || "",
  );
  const [hanTt, setHanTt] = useState<number>(
    voucher?.han_tt ?? initialInherited?.han_tt ?? 30,
  );
  const [tyGia, setTyGia] = useState<number>(
    voucher?.ty_gia ?? initialInherited?.ty_gia ?? 1.0,
  );
  const [maTte, setMaTte] = useState<string>(
    voucher?.ma_tte || initialInherited?.ma_tte || "VND",
  );
  const [maNx, setMaNx] = useState<string>(
    voucher?.ma_nx || initialInherited?.ma_nx || "131",
  );
  const [tk2, setTk2] = useState<string>(
    voucher?.tk2 || initialInherited?.tk2 || "1311",
  );
  const [tk3, setTk3] = useState<string>(
    voucher?.tk3 || initialInherited?.tk3 || "33311",
  );
  const [thueGtgt, setThueGtgt] = useState<number>(
    voucher?.thue_gtgt ?? initialInherited?.thue_gtgt ?? 0,
  );
  const [loaiCk, setLoaiCk] = useState<string>(
    voucher?.loai_ck || initialInherited?.loai_ck || "2",
  );
  const [maCt, setMaCt] = useState<string>(resolvedInitialMaCt);
  const effectiveMaCt: "X1" | "N5" =
    (maCt || resolvedInitialMaCt).trim().toUpperCase() === "N5" ? "N5" : "X1";
  const isReturn = effectiveMaCt === "N5";
  const fixedTt: "C" | "K" = isReturn ? "K" : "C";
  const [maDtGtGt, setMaDtGtGt] = useState<string>(
    voucher?.ma_dtgtgt || initialInherited?.ma_dtgtgt || "",
  );
  const [maVm, setMaVm] = useState<string>("");
  const [showAccountPicker, setShowAccountPicker] = useState<boolean>(false);
  const [accountQuery, setAccountQuery] = useState<string>("");

  // Detail Items State
  const [items, setItems] = useState<VoucherDetail[]>(() => {
    const initialTt: "C" | "K" = resolvedInitialMaCt === "N5" ? "K" : "C";
    if (voucher?.items && voucher.items.length > 0) {
      return voucher.items.map((it) =>
        calcLoai2Item(
          { ...it, gia_tb_tt: initialTt },
          voucher.ty_gia || 1.0,
          "",
          voucher.ma_tte || "VND",
          initialTt,
        ),
      );
    }
    if (initialInherited?.items && initialInherited.items.length > 0) {
      return initialInherited.items.map((it) =>
        calcLoai2Item(
          { ...it, gia_tb_tt: initialTt },
          initialInherited.ty_gia || 1.0,
          "",
          initialInherited.ma_tte || "VND",
          initialTt,
        ),
      );
    }
    return [emptyDetailRow(initialTt === "K")];
  });

  const [activeRowIndex, setActiveRowIndex] = useState<number>(0);
  const [highlightSpecs, setHighlightSpecs] = useState<boolean>(() => {
    try {
      return localStorage.getItem("vfp_highlight_spec_ten_vt") !== "0";
    } catch {
      return true;
    }
  });
  const toggleHighlightSpecs = useCallback(() => {
    setHighlightSpecs((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("vfp_highlight_spec_ten_vt", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<InvalidVoucherField>(null);

  const itemsLatestRef = useRef<VoucherDetail[]>(items);
  itemsLatestRef.current = items;
  const activeRowIndexRef = useRef<number>(activeRowIndex);
  activeRowIndexRef.current = activeRowIndex;

  const {
    historyCounts,
    pushUndoSnapshot,
    resetHistory,
    handleUndo,
    handleRedo,
  } = useVoucherHistory({
    itemsLatestRef,
    setItems,
    setActiveRowIndex,
  });

  const tenDtEditedRef = useRef<boolean>(false);
  const maDtRef = useRef<string>(maDt);
  maDtRef.current = maDt;
  const maDtValueRef = useRef<string>(maDt);
  const committedMaDtRef = useRef<string>(
    isCreate ? "" : (voucher?.ma_dt || "").trim().toUpperCase(),
  );
  useEffect(() => {
    maDtValueRef.current = maDt;
  }, [maDt]);

  const [maDtError, setMaDtError] = useState<string | null>(null);
  const lastWarnedMaDtRef = useRef<string>("");

  const [debtInfo, setDebtInfo] = useState<DebtInfoSummary | null>(null);
  const [debtDialog, setDebtDialog] = useState<DebtDialogState | null>(null);
  const debtDialogRef = useRef<HTMLDivElement | null>(null);
  const accountPickerRef = useRef<HTMLDivElement | null>(null);
  const accountInputRef = useRef<HTMLInputElement | null>(null);
  useModalLock(!!debtDialog, debtDialogRef);
  useModalLock(showAccountPicker, accountPickerRef);

  // Preload catalog indexes on mount
  useEffect(() => {
    initCustomerIndex();
    initProductIndex();
    initCatalogCache();
  }, []);

  const {
    handleSelectCustomer,
    handleSelectXe,
    fetchXeOptionsLocal,
    fetchTaiKhoanOptionsLocal,
    fetchKhachHangOptionsLocal,
    openValidatedDebtDialog,
  } = useVoucherCustomer({
    voucher,
    voucherStt,
    isCreate,
    isReturn,
    isWarehouse,
    maDt,
    setMaDt,
    tenDt,
    setTenDt,
    diaChi,
    setDiaChi,
    setOngBa,
    maBp,
    setMaBp,
    tenBp,
    setTenBp,
    maXe,
    setMaXe,
    tenXe,
    setTenXe,
    setHanTt,
    setMaDtGtGt,
    setMaVm,
    maDtError,
    setMaDtError,
    setDebtInfo,
    setDebtDialog,
    maDtRef,
    maDtValueRef,
    committedMaDtRef,
    lastWarnedMaDtRef,
  });

  useWarehouseOverlaySync({
    warehouseSyncPayload,
    fixedTt,
    tyGia,
    maTte,
    isReturn,
    ngayCt,
    maDtRef,
    itemsLatestRef,
    activeRowIndexRef,
    pushUndoSnapshot,
    setItems,
    setActiveRowIndex,
    onClearWarehouseSyncPayload,
  });

  // Note: saving state is managed by useVoucherSave; keep draft sync in order
  const [savingFlag, setSavingFlag] = useState(false);

  const {
    pendingDraft,
    setPendingDraft,
    clearDraft,
    currentSnapshot,
    savedSnapshotRef,
    isDirty,
    isDirtyRef,
  } = useVoucherDraft({
    voucherMode,
    maCt: effectiveMaCt,
    isCreate,
    isEditable,
    voucherStt,
    saving: savingFlag,
    ngayCt,
    soCt,
    maDt,
    tenDt,
    dienGiai0,
    maXe,
    items,
    userEditedSoCtRef,
    tenDtEditedRef,
  });

  const { saving, handleSave } = useVoucherSave({
    voucher,
    voucherStt,
    voucherCreator,
    isCreate,
    isReturn,
    isWarehouse,
    isDifferentCreator,
    apiDbMode,
    effectiveMaCt,
    fixedTt,
    ngayCt,
    soCt,
    setSoCt,
    maDt,
    maDtError,
    setMaDtError,
    tenDt,
    ongBa,
    diaChi,
    dienGiai0,
    maBp,
    tenBp,
    maXe,
    tenXe,
    hanTt,
    tyGia,
    maTte,
    maNx,
    tk2,
    tk3,
    thueGtgt,
    loaiCk,
    maDtGtGt,
    itemsLatestRef,
    userEditedSoCtRef,
    autoSuggestedSoCtRef,
    lastWarnedMaDtRef,
    ngayCtInputRef,
    maDtInputRef,
    detailGridRef,
    setActiveRowIndex,
    setErrorMessage,
    setInvalidField,
    setDebtDialog,
    clearDraft,
    currentSnapshot,
    savedSnapshotRef,
    onSaveSuccess,
  });

  useEffect(() => {
    setSavingFlag(saving);
  }, [saving]);

  const { handleRestoreDraft, markRestoreGridFocus } = useVoucherLifecycle({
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
  });

  const requestClose = useCallback(() => {
    clearDraft();
    onBack();
  }, [clearDraft, onBack]);

  useEffect(() => {
    if (!showAccountPicker) return;
    setAccountQuery("");
    const timer = window.setTimeout(() => {
      accountInputRef.current?.focus();
    }, 30);
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(accountPickerRef)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setShowAccountPicker(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [showAccountPicker]);

  const closeDebtDialog = useCallback(() => {
    const target = debtDialog?.focusTarget ?? "tenDt";
    setDebtDialog(null);
    if (target === "none") return;
    const focusField = () => {
      const el =
        target === "maDt" ? maDtInputRef.current : tenDtInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    };
    setTimeout(focusField, 0);
    setTimeout(focusField, 35);
  }, [debtDialog]);

  useEffect(() => {
    if (!debtDialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModal(debtDialogRef)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeDebtDialog();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [debtDialog, closeDebtDialog]);

  const handleLookupPrice = useCallback(
    async (maVt: string) => {
      const price = await fetchPrice(maVt, maDt, ngayCt);
      if (!price) return null;
      return {
        gia_nt9: price.gia,
        chiet_khau: price.chiet_khau,
        expired: price.expired,
      };
    },
    [maDt, ngayCt],
  );

  const handleItemChange = useCallback(
    (idx: number, updatedItem: VoucherDetail, fieldName?: string) => {
      const curr = itemsLatestRef.current;
      pushUndoSnapshot(curr);
      const calculated = calcLoai2Item(
        { ...updatedItem, gia_tb_tt: fixedTt },
        tyGia,
        fieldName || "",
        maTte,
        fixedTt,
      );
      const next = [...curr];
      next[idx] = calculated;
      itemsLatestRef.current = next;
      setItems(next);
      setInvalidField((prev) => (prev === "items" ? null : prev));
    },
    [fixedTt, tyGia, maTte, pushUndoSnapshot],
  );

  const handleDeleteItem = useCallback(
    (idx: number) => {
      const curr = itemsLatestRef.current;
      if (curr.length <= 1) return;
      pushUndoSnapshot(curr);
      const next = curr.filter((_, i) => i !== idx);
      const nextActive = Math.min(idx, next.length - 1);
      const colIdx = detailGridRef.current?.getFocusedColumnIndex();
      detailGridRef.current?.scheduleFocusCell(nextActive, colIdx);
      itemsLatestRef.current = next;
      setItems(next);
      setActiveRowIndex(nextActive);
    },
    [pushUndoSnapshot],
  );

  const handleAddItem = useCallback(() => {
    setErrorMessage(null);
    const curr = itemsLatestRef.current;
    const currActive = activeRowIndexRef.current;

    let emptyIdx = -1;
    if (
      currActive >= 0 &&
      currActive < curr.length &&
      (!curr[currActive]?.ma_vt || !curr[currActive].ma_vt.trim())
    ) {
      emptyIdx = currActive;
    } else {
      emptyIdx = curr.findIndex((it) => !it.ma_vt || !it.ma_vt.trim());
    }

    if (emptyIdx >= 0) {
      setActiveRowIndex(emptyIdx);
      detailGridRef.current?.focusMaVt(emptyIdx);
      return;
    }

    pushUndoSnapshot(curr);
    const next = [...curr, emptyDetailRow(isReturn)];
    itemsLatestRef.current = next;
    setItems(next);
    setActiveRowIndex(next.length - 1);
  }, [isReturn, pushUndoSnapshot]);

  const handleDuplicateRow = useCallback(
    (idx?: number) => {
      const curr = itemsLatestRef.current;
      if (curr.length === 0) return;
      const targetIdx = Math.max(
        0,
        Math.min(idx ?? activeRowIndexRef.current, curr.length - 1),
      );
      const source = curr[targetIdx];
      if (!source || !source.ma_vt?.trim()) return;
      pushUndoSnapshot(curr);
      const cloned: VoucherDetail = {
        ...source,
        stt: undefined,
        stt_px: undefined,
        stt0: Math.random().toString(36).substring(2, 9),
      };
      const insertAt = targetIdx + 1;
      const next = [
        ...curr.slice(0, insertAt),
        cloned,
        ...curr.slice(insertAt),
      ];
      itemsLatestRef.current = next;
      setItems(next);
      setActiveRowIndex(insertAt);
      const colIdx = detailGridRef.current?.getFocusedColumnIndex();
      detailGridRef.current?.scheduleFocusCell(insertAt, colIdx);
    },
    [pushUndoSnapshot],
  );

  const totals = useMemo(
    () => calcVoucherTotals(items, tyGia, thueGtgt, loaiCk),
    [items, tyGia, thueGtgt, loaiCk],
  );

  const openDebtLedger = useCallback(() => {
    openValidatedDebtDialog(onViewDebt);
  }, [openValidatedDebtDialog, onViewDebt]);

  const openDebtReconciliation = useCallback(() => {
    openValidatedDebtDialog(onViewDebtReconciliation);
  }, [openValidatedDebtDialog, onViewDebtReconciliation]);

  const {
    showPriceCalc,
    calcInitialPrice,
    calcTargetLabel,
    handleOpenPriceCalc,
    handleClosePriceCalc,
    handleApplyCalculatedPrice,
  } = useVoucherPriceCalc({
    isWarehouse,
    isSuspended,
    isEditable,
    items,
    activeRowIndex,
    itemsLatestRef,
    detailGridRef,
    handleItemChange,
  });

  const handleOpenWarehouseSlipFromRow = useCallback(() => {
    if (isWarehouse || isSuspended || !isEditable || !onOpenWarehouseSlip) {
      return;
    }
    const curr = itemsLatestRef.current;
    const row = curr[activeRowIndexRef.current] ?? curr[activeRowIndex];
    const sttPx = (row?.stt_px || "").trim();
    if (!sttPx) {
      setErrorMessage(
        "Dòng đang chọn không gắn phiếu kho (chỉ mở được các dòng đã lấy từ kho).",
      );
      return;
    }
    setErrorMessage(null);
    markRestoreGridFocus(detailGridRef.current?.getFocusedColumnIndex());
    onOpenWarehouseSlip(sttPx);
  }, [isWarehouse, isSuspended, isEditable, onOpenWarehouseSlip, activeRowIndex, markRestoreGridFocus]);

  useVoucherShortcuts({
    isEditable,
    isSuspended,
    isWarehouse,
    saving,
    activeRowIndex,
    onViewDebt,
    openDebtLedger,
    onViewDebtReconciliation,
    openDebtReconciliation,
    requestClose,
    handleSave,
    handleDeleteItem,
    handleAddItem,
    handleDuplicateRow,
    handleUndo,
    handleRedo,
    handleOpenPriceCalc,
    onOpenAccountPicker: () => setShowAccountPicker(true),
    onOpenWarehouseSlip: handleOpenWarehouseSlipFromRow,
    maDtInputRef,
  });

  const headerOrderedRefs = [
    ngayCtInputRef,
    soCtInputRef,
    maDtInputRef,
    tenDtInputRef,
    dienGiaiInputRef,
    maXeInputRef,
  ];
  const focusHeaderControl = (el: HTMLElement | null | undefined) => {
    if (!el) return;
    el.focus();
    if (el instanceof HTMLInputElement && el.type !== "date") {
      setTimeout(() => {
        if (document.activeElement === el) el.select();
      }, 0);
    }
  };
  const handleHeaderArrowNav = (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number,
  ) => {
    const el = e.currentTarget;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (idx < headerOrderedRefs.length - 1) {
        focusHeaderControl(headerOrderedRefs[idx + 1].current);
      } else {
        focusHeaderControl(firstMaVtRef.current);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (idx > 0) {
        focusHeaderControl(headerOrderedRefs[idx - 1].current);
      }
    } else if (e.key === "ArrowLeft") {
      const atStart =
        el.type === "date" ||
        (el.selectionStart === 0 && el.selectionEnd === 0) ||
        (el.selectionStart === 0 && el.selectionEnd === el.value.length);
      if (atStart && idx > 0) {
        e.preventDefault();
        focusHeaderControl(headerOrderedRefs[idx - 1].current);
      }
    } else if (e.key === "ArrowRight") {
      const atEnd =
        el.type === "date" ||
        (el.selectionStart === el.value.length &&
          el.selectionEnd === el.value.length) ||
        (el.selectionStart === 0 && el.selectionEnd === el.value.length);
      if (atEnd) {
        e.preventDefault();
        if (idx < headerOrderedRefs.length - 1) {
          focusHeaderControl(headerOrderedRefs[idx + 1].current);
        } else {
          focusHeaderControl(firstMaVtRef.current);
        }
      }
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 w-full bg-white overflow-hidden">
      <VoucherFormHeaderBar
        isWarehouse={isWarehouse}
        isReturn={isReturn}
        isCreate={isCreate}
        isEdit={isEdit}
        isDirty={isDirty}
        isDifferentCreator={isDifferentCreator}
        isAccountingConfirmed={Boolean(
          isWarehouse && !isCreate && voucher?.picked_up,
        )}
        hasVoucher={Boolean(voucher)}
        voucherCreator={voucherCreator}
        voucherStt={voucher?.stt}
        maDt={maDt}
        pendingDraft={pendingDraft}
        errorMessage={errorMessage}
        onPrint={onPrint}
        onViewDebt={onViewDebt}
        onViewDebtReconciliation={onViewDebtReconciliation}
        onRequestClose={requestClose}
        onRestoreDraft={handleRestoreDraft}
        onDismissDraft={() => {
          clearDraft();
          setPendingDraft(null);
        }}
        onClearError={() => {
          setErrorMessage(null);
          setInvalidField(null);
        }}
      />

      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-y-auto md:overflow-hidden">
        <VoucherMasterSection
          isWarehouse={isWarehouse}
          isReturn={isReturn}
          isEditable={isEditable}
          invalidField={invalidField}
          setInvalidField={setInvalidField}
          ngayCt={ngayCt}
          setNgayCt={setNgayCt}
          soCt={soCt}
          setSoCt={setSoCt}
          maVm={maVm}
          debtInfo={debtInfo}
          isOverDebtLimit={!!debtInfo?.is_over_limit}
          maDt={maDt}
          setMaDt={setMaDt}
          maDtError={maDtError}
          setMaDtError={setMaDtError}
          tenDt={tenDt}
          setTenDt={setTenDt}
          diaChi={diaChi}
          ongBa={ongBa}
          maBp={maBp}
          tenBp={tenBp}
          dienGiai0={dienGiai0}
          setDienGiai0={setDienGiai0}
          fallbackDienGiai={
            voucher?.dien_giai0 || initialInherited?.dien_giai0 || ""
          }
          maXe={maXe}
          setMaXe={setMaXe}
          tenXe={tenXe}
          maNx={maNx}
          tk2={tk2}
          ngayCtInputRef={ngayCtInputRef}
          soCtInputRef={soCtInputRef}
          maDtInputRef={maDtInputRef}
          tenDtInputRef={tenDtInputRef}
          dienGiaiInputRef={dienGiaiInputRef}
          maXeInputRef={maXeInputRef}
          pickupBtnRef={pickupBtnRef}
          firstMaVtRef={firstMaVtRef}
          autoSuggestedSoCtRef={autoSuggestedSoCtRef}
          userEditedSoCtRef={userEditedSoCtRef}
          maDtValueRef={maDtValueRef}
          committedMaDtRef={committedMaDtRef}
          lastWarnedMaDtRef={lastWarnedMaDtRef}
          tenDtEditedRef={tenDtEditedRef}
          onViewDebt={onViewDebt}
          openDebtLedger={openDebtLedger}
          onViewDebtReconciliation={onViewDebtReconciliation}
          openDebtReconciliation={openDebtReconciliation}
          onOpenPickup={onOpenPickup}
          handleSelectCustomer={handleSelectCustomer}
          handleSelectXe={handleSelectXe}
          fetchKhachHangOptionsLocal={fetchKhachHangOptionsLocal}
          fetchXeOptionsLocal={fetchXeOptionsLocal}
          focusHeaderControl={focusHeaderControl}
          handleHeaderArrowNav={handleHeaderArrowNav}
        />

        <VoucherGridToolbar
          items={items}
          activeRowIndex={activeRowIndex}
          ngayCt={ngayCt}
          maTte={maTte}
          isWarehouse={isWarehouse}
          isEditable={isEditable}
          voucherKey={voucherStt || (isCreate ? "NEW" : "VIEW")}
          historyCounts={historyCounts}
          highlightSpecs={highlightSpecs}
          totalQty={totals.totalQty}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onDuplicateRow={handleDuplicateRow}
          onToggleHighlightSpecs={toggleHighlightSpecs}
        />

        {/* Main Data Grid */}
        <div
          className="flex-1 min-w-0 md:overflow-hidden bg-white relative"
          data-purpose="ledger-table-container"
        >
          <DetailGrid
            gridRef={detailGridRef}
            items={items}
            currency={maTte}
            variant="form"
            voucherMode={voucherMode}
            maCt={effectiveMaCt}
            editable={isEditable}
            highlightSpecs={highlightSpecs}
            activeRowIndex={activeRowIndex}
            onSelectRow={setActiveRowIndex}
            onChangeItem={handleItemChange}
            onDeleteItem={handleDeleteItem}
            onAddItem={handleAddItem}
            onValidationError={(msg) => setErrorMessage(msg)}
            firstMaVtRef={firstMaVtRef}
            onLookupPrice={handleLookupPrice}
          />
        </div>
      </div>

      <VoucherFormFooter
        isEditable={isEditable}
        isWarehouse={isWarehouse}
        isDifferentCreator={isDifferentCreator}
        voucherCreator={voucherCreator}
        saving={saving}
        maTte={maTte}
        totals={totals}
        onSave={handleSave}
        onRequestClose={requestClose}
        onOpenPriceCalc={handleOpenPriceCalc}
      />

      <VoucherFormModals
        items={items}
        activeRowIndex={activeRowIndex}
        debtDialog={debtDialog}
        debtDialogRef={debtDialogRef}
        onCloseDebtDialog={closeDebtDialog}
        showAccountPicker={showAccountPicker}
        accountPickerRef={accountPickerRef}
        accountInputRef={accountInputRef}
        accountQuery={accountQuery}
        setAccountQuery={setAccountQuery}
        fetchTaiKhoanOptionsLocal={fetchTaiKhoanOptionsLocal}
        onSelectAccount={(code) => {
          if (activeRowIndex >= 0 && activeRowIndex < items.length) {
            const row = items[activeRowIndex];
            handleItemChange(
              activeRowIndex,
              { ...row, tk_du2: code },
              "TK_DU2",
            );
          }
          setShowAccountPicker(false);
        }}
        onCloseAccountPicker={() => setShowAccountPicker(false)}
        showPriceCalc={showPriceCalc}
        calcInitialPrice={calcInitialPrice}
        calcTargetLabel={calcTargetLabel}
        onApplyCalculatedPrice={handleApplyCalculatedPrice}
        onClosePriceCalc={handleClosePriceCalc}
      />
    </div>
  );
};
