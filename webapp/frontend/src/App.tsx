import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  lazy,
  Suspense,
} from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useVouchers } from "./hooks/useVouchers";
import { useHotkeys } from "./hooks/useHotkeys";
import { useToastNotification } from "./hooks/useToastNotification";
import { useWarehouseOverlayFlow } from "./hooks/useWarehouseOverlayFlow";
import { useVoucherCrudActions } from "./hooks/useVoucherCrudActions";
import { peek, invalidate } from "./lib/apiCache";
import { VoucherList } from "./components/VoucherList";
import { TopHeaderBar } from "./components/TopHeaderBar";
import { ToastBanner } from "./components/app/ToastBanner";
import { DeleteVoucherModal } from "./components/app/DeleteVoucherModal";
import { ActiveFilterBar } from "./components/app/ActiveFilterBar";
import { VoucherBottomToolbar } from "./components/app/VoucherBottomToolbar";
import { getTodayDate } from "./lib/format";
import { computeOptimisticNextSoCt } from "./lib/voucherNumbering";
import { invalidatePrintCache } from "./lib/printCache";
import {
  VoucherFullDetail,
  VoucherDetail,
  VoucherMode,
} from "./types/voucher";
import { RefreshCw, Truck } from "lucide-react";

const loadVoucherForm = () =>
  import("./components/VoucherForm").then((m) => ({ default: m.VoucherForm }));
const VoucherForm = lazy(loadVoucherForm);
const FilterDialog = lazy(() =>
  import("./components/FilterDialog").then((m) => ({ default: m.FilterDialog })),
);
const PickupDialog = lazy(() =>
  import("./components/PickupDialog").then((m) => ({ default: m.PickupDialog })),
);
const DebtPanel = lazy(() =>
  import("./components/DebtPanel").then((m) => ({ default: m.DebtPanel })),
);
const DebtReconciliationPanel = lazy(() =>
  import("./components/DebtReconciliationPanel").then((m) => ({
    default: m.DebtReconciliationPanel,
  })),
);
const PrintPreview = lazy(() =>
  import("./components/PrintPreview").then((m) => ({ default: m.PrintPreview })),
);
const ShortcutsDialog = lazy(() =>
  import("./components/ShortcutsDialog").then((m) => ({
    default: m.ShortcutsDialog,
  })),
);

export function App({
  initialVoucherMode,
}: {
  initialVoucherMode?: VoucherMode;
} = {}) {
  const {
    voucherMode,
    setVoucherMode,
    vouchers,
    pagination,
    summary,
    filters,
    loading,
    selectedStt,
    setSelectedStt,
    flashStt,
    listDetail,
    listDetailLoading,
    debtAmount,
    activeVoucher,
    handleOpenDetail,
    handleCloseDetail,
    optimisticUpsertVoucher,
    optimisticDeleteVoucher,
    isFilterOpen,
    setIsFilterOpen,
    handleApplyFilter,
    handleChangePage,
    refresh,
    isPrintOpen,
    setIsPrintOpen,
    printStts,
    printInGia,
    printCopies,
    printMode,
    handleOpenPrint,
    isPickupOpen,
    setIsPickupOpen,
    isDebtOpen,
    setIsDebtOpen,
    isDebtReconOpen,
    setIsDebtReconOpen,
    debtMaDt,
    handleOpenDebt,
    handleOpenDebtRecon,
  } = useVouchers(initialVoucherMode);

  useEffect(() => {
    if (initialVoucherMode && initialVoucherMode !== voucherMode) {
      setVoucherMode(initialVoucherMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialVoucherMode]);

  const { toast, showToast, dismissToast } = useToastNotification();
  const customerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [printPrice, setPrintPrice] = useState<"1" | "0">("1");
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const pendingClearMarkedRef = useRef<boolean>(false);

  // Idle-prefetch VoucherForm chunk để bấm F2/F3 mở tức thì
  useEffect(() => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(() => {
        void loadVoucherForm();
      }, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => {
      void loadVoucherForm();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const [inheritedData, setInheritedData] =
    useState<Partial<VoucherFullDetail> | null>(null);
  const [pickupPayload, setPickupPayload] = useState<{
    items: VoucherDetail[];
    ma_xe?: string;
    ma_dt?: string;
    ngay_ct?: string;
  } | null>(null);

  const toggleMark = useCallback((stt: string | null) => {
    if (!stt) return;
    setMarked((prev) => {
      const next = new Set(prev);
      if (next.has(stt)) next.delete(stt);
      else next.add(stt);
      return next;
    });
  }, []);

  const handleToggleSelectAll = useCallback(
    (selectAll: boolean) => {
      setMarked(selectAll ? new Set(vouchers.map((v) => v.stt)) : new Set());
    },
    [vouchers],
  );

  // Đồng bộ URL route
  const { stt: sttParam } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const state = location.state as {
      batchCreatedStts?: string[];
      batchSummaryMessage?: string;
    } | null;
    if (!state?.batchCreatedStts || state.batchCreatedStts.length === 0) return;

    const createdStts = state.batchCreatedStts.filter(Boolean);
    if (createdStts.length === 0) return;

    invalidate("vouchers:");
    setMarked(new Set(createdStts));
    setSelectedStt(createdStts[0]);
    refresh({ silent: false });
    showToast(
      `${state.batchSummaryMessage || `Đã xuất thành công ${createdStts.length} phiếu theo xe.`} Đã đánh dấu sẵn ${createdStts.length} phiếu — bấm F7 / Ctrl+F7 để in.`,
      "success",
    );
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.state, location.pathname, location.search, navigate, refresh, setSelectedStt, showToast]);

  const isNew = sttParam === "new";
  const routeBase =
    initialVoucherMode === "return"
      ? "/sales-returns"
      : initialVoucherMode === "warehouse"
        ? "/warehouse-slips"
        : "/sales-invoices";

  const navToDetail = useCallback(
    (stt: string) => {
      navigate(`${routeBase}/${encodeURIComponent(stt)}`);
    },
    [navigate, routeBase],
  );
  const navToNew = useCallback(() => navigate(`${routeBase}/new`), [navigate, routeBase]);
  const navToList = useCallback(() => navigate(routeBase), [navigate, routeBase]);
  const openFilterModal = useCallback(() => setIsFilterOpen(true), [setIsFilterOpen]);

  const apiDbMode: "sales" | "warehouse" =
    voucherMode === "warehouse" ? "warehouse" : "sales";

  const editingVoucher = useMemo<VoucherFullDetail | null>(() => {
    if (!sttParam || isNew) return null;
    if (activeVoucher?.stt === sttParam) return activeVoucher;
    const header = vouchers.find((v) => v.stt === sttParam);
    const cached = peek<any>(`voucher:${apiDbMode}:${sttParam}`);
    if (cached?.success && cached.data?.stt === sttParam) {
      return {
        ...(cached.data as VoucherFullDetail),
        picked_up: header?.picked_up ?? cached.data.picked_up,
      };
    }
    if (header) {
      return {
        ...header,
        items: selectedStt === sttParam ? listDetail : [],
      };
    }
    return null;
  }, [sttParam, isNew, activeVoucher, apiDbMode, vouchers, selectedStt, listDetail]);

  const activeMaCt: "X1" | "N5" =
    voucherMode === "return" ||
    (!isNew &&
      (editingVoucher?.ma_ct || "").trim().toUpperCase() === "N5")
      ? "N5"
      : "X1";

  useEffect(() => {
    if (sttParam && !isNew) {
      if (activeVoucher?.stt !== sttParam) {
        handleOpenDetail(sttParam);
      }
    } else if (!sttParam) {
      if (activeVoucher) {
        handleCloseDetail();
      }
      setInheritedData(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sttParam]);

  const currentSelectedVoucher =
    vouchers.find((v) => v.stt === selectedStt) ||
    (vouchers.length > 0 ? vouchers[0] : null);

  const [pickupParams, setPickupParams] = useState<{
    maDt?: string;
    ngayCt?: string;
  }>({});

  const {
    warehouseOverlay,
    setWarehouseOverlay,
    warehouseSyncPayload,
    setWarehouseSyncPayload,
    pickupRefreshTrigger,
    setPickupRefreshTrigger,
    pickupFocusStt,
    setPickupFocusStt,
    pickupHiddenStts,
    setPickupHiddenStts,
    pickupOptimisticSlip,
    handleOpenWarehouseSlipFromVoucherForm,
    handleCreateWarehouseSlipFromPickup,
    handleEditWarehouseSlipFromPickup,
    handleWarehouseOverlaySaveSuccess,
  } = useWarehouseOverlayFlow({
    activeMaCt,
    activeVoucher,
    currentSelectedVoucher,
    pickupParams,
    showToast,
  });

  const {
    deleteTarget,
    setDeleteTarget,
    deleteDialogRef,
    handleActionNew,
    handleActionCopy,
    handleActionEdit,
    handleActionDelete,
    handleActionPrint,
    handleConfirmDelete,
  } = useVoucherCrudActions({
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
  });

  const optimisticNextSoCt = useMemo(
    () =>
      computeOptimisticNextSoCt(
        vouchers,
        voucherMode,
        inheritedData?.ngay_ct || getTodayDate(),
      ),
    [vouchers, voucherMode, inheritedData?.ngay_ct],
  );

  const handleOpenPickup = (maDt?: string, ngayCt?: string) => {
    setPickupParams({
      maDt: maDt || activeVoucher?.ma_dt || currentSelectedVoucher?.ma_dt || "",
      ngayCt:
        ngayCt ||
        activeVoucher?.ngay_ct ||
        currentSelectedVoucher?.ngay_ct ||
        undefined,
    });
    setIsPickupOpen(true);
  };

  const hasAnyModalOpen =
    !!warehouseOverlay ||
    isPickupOpen ||
    isFilterOpen ||
    isDebtOpen ||
    isDebtReconOpen ||
    isShortcutsOpen ||
    isPrintOpen ||
    !!deleteTarget;

  useHotkeys(
    {
      onF2: () => {
        if (!sttParam) handleActionNew();
      },
      onCtrlM: () => {
        if (!sttParam) handleActionNew();
      },
      onCtrlF2: () => {
        if (!sttParam) handleActionCopy();
      },
      onF3: () => {
        if (!sttParam) handleActionEdit();
      },
      onEnter: () => {
        if (!sttParam) handleActionEdit();
      },
      onF4: !sttParam
        ? () => {
            customerSearchInputRef.current?.focus();
            customerSearchInputRef.current?.select();
          }
        : undefined,
      onF5: !sttParam ? () => refresh() : undefined,
      onCtrlF3: () => showToast("Ctrl+F3 - Sửa mẫu in."),
      onF6: () => showToast("F6 - Nhập số IMEI."),
      onF7: !sttParam ? () => handleActionPrint() : undefined,
      onQuickPrint: (inGia, copies) => {
        if (!sttParam) handleActionPrint({ inGia, copies });
      },
      onPreview: () => {
        if (!sttParam) handleActionPrint({ mode: "preview" });
      },
      onF8: () => {
        if (!sttParam) handleActionDelete();
      },
      onF9: !sttParam ? () => setIsFilterOpen(true) : undefined,
      onSpace: () => {
        if (!sttParam) toggleMark(selectedStt);
      },
      onCtrlA: () => {
        if (!sttParam) {
          setMarked(new Set(vouchers.map((v) => v.stt)));
          showToast(`Đã chọn tất cả ${vouchers.length} chứng từ.`);
        }
      },
      onCtrlU: () => {
        if (!sttParam) {
          setMarked(new Set());
          showToast("Đã bỏ chọn tất cả chứng từ.");
        }
      },
      onCtrlShiftE: () => {
        if (!sttParam) {
          handleOpenDebt(
            (currentSelectedVoucher?.ma_dt || "").trim().toUpperCase(),
          );
        }
      },
      onCtrlShiftH: () => {
        if (!sttParam) {
          handleOpenDebtRecon(
            (currentSelectedVoucher?.ma_dt || "").trim().toUpperCase(),
          );
        }
      },
      onEscape: () => {
        if (deleteTarget) setDeleteTarget(null);
        else if (isPrintOpen) setIsPrintOpen(false);
        else if (isShortcutsOpen) setIsShortcutsOpen(false);
        else if (isDebtReconOpen) setIsDebtReconOpen(false);
        else if (isDebtOpen) setIsDebtOpen(false);
        else if (isPickupOpen) setIsPickupOpen(false);
        else if (isFilterOpen) setIsFilterOpen(false);
      },
      onCtrlHome: () => {
        if (!sttParam && vouchers.length > 0) setSelectedStt(vouchers[0].stt);
      },
      onCtrlEnd: () => {
        if (!sttParam && vouchers.length > 0)
          setSelectedStt(vouchers[vouchers.length - 1].stt);
      },
    },
    !hasAnyModalOpen,
  );

  const handleHotkeyBarAction = (actionId: string) => {
    switch (actionId) {
      case "NEW":
        handleActionNew();
        break;
      case "EDIT":
        handleActionEdit();
        break;
      case "IMEI":
        showToast("F6 - Nhập số IMEI.");
        break;
      case "DELETE":
        handleActionDelete();
        break;
      case "FILTER":
        setIsFilterOpen(true);
        break;
      case "PRINT":
        handleActionPrint();
        break;
      case "PREVIEW":
        handleActionPrint({ mode: "preview" });
        break;
      case "TOGGLE_MARK":
        toggleMark(selectedStt);
        break;
      case "SELECT_ALL":
        setMarked(new Set(vouchers.map((v) => v.stt)));
        break;
      case "DESELECT_ALL":
        setMarked(new Set());
        break;
      case "ESCAPE":
        if (deleteTarget) setDeleteTarget(null);
        else if (isPrintOpen) setIsPrintOpen(false);
        else if (isDebtReconOpen) setIsDebtReconOpen(false);
        else if (isDebtOpen) setIsDebtOpen(false);
        else if (isPickupOpen) setIsPickupOpen(false);
        else if (isFilterOpen) setIsFilterOpen(false);
        else if (sttParam) navToList();
        break;
      default:
        break;
    }
  };

  // Phím `/` trên danh sách: nhảy nhanh vào ô tìm kiếm khách hàng
  useEffect(() => {
    if (sttParam || hasAnyModalOpen) return;
    const onSlashKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLInputElement &&
        !active.readOnly &&
        ["text", "search", "email", "password", "tel", "url", "number", "date"].includes(
          (active.type || "text").toLowerCase(),
        )
      ) {
        return;
      }
      if (
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      customerSearchInputRef.current?.focus();
      customerSearchInputRef.current?.select();
    };
    window.addEventListener("keydown", onSlashKey);
    return () => window.removeEventListener("keydown", onSlashKey);
  }, [sttParam, hasAnyModalOpen]);

  return (
    <>
      <div className="flex flex-col h-full w-full overflow-hidden bg-surface app-print-hide">
        <ToastBanner toast={toast} onDismiss={dismissToast} />

        <DeleteVoucherModal
          deleteTarget={deleteTarget}
          dialogRef={deleteDialogRef}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />

        {/* Top Global Header (ẩn khi đang mở form Thêm mới / Sửa chứng từ) */}
        {!sttParam && (
          <>
            <TopHeaderBar
              voucherMode={voucherMode}
              onChangeVoucherMode={(nextMode) => {
                setVoucherMode(nextMode);
                const nextPath =
                  nextMode === "return"
                    ? "/sales-returns"
                    : nextMode === "warehouse"
                      ? "/warehouse-slips"
                      : "/sales-invoices";
                navigate(nextPath);
              }}
              filters={filters}
              loading={loading}
              onApplyFilter={handleApplyFilter}
              onRefresh={refresh}
              customerSearchInputRef={customerSearchInputRef}
              extraRightActions={
                voucherMode === "sales" ? (
                  <button
                    type="button"
                    onClick={() => navigate("/sales-invoices/truck-batch")}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded bg-sky-700 hover:bg-sky-600 text-white border border-sky-500/60 text-xs font-semibold shadow-xs transition cursor-pointer whitespace-nowrap"
                    title="Mở Bàn soát nhanh & Xuất hàng loạt cả chuyến xe trong 1 lần"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Xuất theo xe</span>
                  </button>
                ) : undefined
              }
            />
            <ActiveFilterBar
              filters={filters}
              onApplyFilter={handleApplyFilter}
            />
          </>
        )}

        {/* Main View Area */}
        <main className="flex-1 overflow-hidden relative min-h-0">
          {sttParam ? (
            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center bg-surface text-xs text-neutral-500 gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-primary-600" />
                  <span>Đang tải biểu mẫu chứng từ...</span>
                </div>
              }
            >
              <VoucherForm
                key={`${voucherMode}:${activeMaCt}:${isNew ? "new" : sttParam}`}
                stt={isNew ? undefined : sttParam}
                mode={isNew ? "M" : "S"}
                voucherMode={voucherMode}
                maCt={activeMaCt}
                isSuspended={!!warehouseOverlay || isDebtOpen || isDebtReconOpen}
                voucher={isNew ? null : editingVoucher}
                initialInherited={inheritedData || undefined}
                suggestedSoCt={isNew ? optimisticNextSoCt : undefined}
                pickupPayload={pickupPayload}
                onClearPickupPayload={() => setPickupPayload(null)}
                warehouseSyncPayload={warehouseSyncPayload}
                onClearWarehouseSyncPayload={() => setWarehouseSyncPayload(null)}
                onBack={navToList}
                onPrint={() => {
                  const targetStt = editingVoucher?.stt || sttParam;
                  if (targetStt && !isNew) {
                    invalidatePrintCache(targetStt);
                    handleOpenPrint(targetStt);
                  }
                }}
                onViewDebt={(dt) => handleOpenDebt(dt)}
                onViewDebtReconciliation={(dt) => handleOpenDebtRecon(dt)}
                onOpenPickup={handleOpenPickup}
                onOpenWarehouseSlip={handleOpenWarehouseSlipFromVoucherForm}
                onSaveSuccess={(newStt, savedVoucher) => {
                  if (savedVoucher) {
                    optimisticUpsertVoucher(savedVoucher, isNew);
                  } else {
                    invalidatePrintCache(newStt);
                    setSelectedStt(newStt);
                    handleCloseDetail({ skipFetch: true });
                    refresh({ silent: vouchers.length > 0 });
                  }
                  navToList();
                  showToast(
                    isNew
                      ? `Đã tạo mới chứng từ ${savedVoucher?.so_ct || ""} thành công.`
                      : `Đã lưu thay đổi chứng từ ${savedVoucher?.so_ct || ""} thành công.`,
                    "success",
                  );
                }}
              />
            </Suspense>
          ) : (
            <VoucherList
              vouchers={vouchers}
              pagination={pagination}
              summary={summary}
              filters={filters}
              loading={loading}
              selectedStt={selectedStt}
              flashStt={flashStt}
              markedStts={marked}
              detailItems={listDetail}
              detailLoading={listDetailLoading}
              debtAmount={debtAmount}
              voucherMode={voucherMode}
              onSelectStt={setSelectedStt}
              onEditVoucher={navToDetail}
              onDeleteVoucher={(v) =>
                setDeleteTarget({
                  stt: v.stt,
                  so_ct: v.so_ct,
                  ma_dt: v.ma_dt,
                  ten_dt: v.ten_dt,
                  ngay_ct: v.ngay_ct,
                  dbMode: apiDbMode,
                })
              }
              onToggleMark={toggleMark}
              onToggleSelectAll={handleToggleSelectAll}
              onOpenFilter={openFilterModal}
              onOpenPrint={handleOpenPrint}
              onOpenPreview={(sttOrStts) =>
                handleOpenPrint(sttOrStts, { mode: "preview" })
              }
              onOpenPickup={handleOpenPickup}
              onOpenDebt={handleOpenDebt}
              onOpenDebtReconciliation={handleOpenDebtRecon}
              onRefresh={refresh}
              onChangePage={handleChangePage}
            />
          )}
        </main>

        {/* Bottom Shortcut Action Toolbar */}
        {!sttParam && (
          <VoucherBottomToolbar
            printPrice={printPrice}
            setPrintPrice={setPrintPrice}
            markedCount={marked.size}
            selectedStt={selectedStt}
            onAction={handleHotkeyBarAction}
            onOpenShortcuts={() => setIsShortcutsOpen(true)}
          />
        )}

        {/* Modals */}
        {isFilterOpen && (
          <Suspense fallback={null}>
            <FilterDialog
              isOpen={isFilterOpen}
              onClose={() => setIsFilterOpen(false)}
              filters={filters}
              onApply={handleApplyFilter}
            />
          </Suspense>
        )}

        {isPickupOpen && (
          <Suspense fallback={null}>
            <PickupDialog
              isOpen={isPickupOpen}
              isSuspended={!!warehouseOverlay || !!deleteTarget}
              maCt={activeMaCt}
              onClose={() => setIsPickupOpen(false)}
              maDt={
                pickupParams.maDt ||
                activeVoucher?.ma_dt ||
                currentSelectedVoucher?.ma_dt ||
                ""
              }
              ngayCt={
                pickupParams.ngayCt ||
                activeVoucher?.ngay_ct ||
                currentSelectedVoucher?.ngay_ct ||
                undefined
              }
              hiddenStts={pickupHiddenStts}
              optimisticSlip={pickupOptimisticSlip}
              refreshTrigger={pickupRefreshTrigger}
              focusStt={pickupFocusStt}
              onCreateWarehouseSlip={() => {
                void handleCreateWarehouseSlipFromPickup();
              }}
              onEditWarehouseSlip={(stt, preview) => {
                void handleEditWarehouseSlipFromPickup(stt, preview);
              }}
              onDeleteWarehouseSlip={(slip) => {
                setDeleteTarget({
                  stt: slip.stt,
                  so_ct: slip.so_ct,
                  ma_dt: slip.ma_dt,
                  ten_dt: slip.ten_dt,
                  ngay_ct: slip.ngay_ct,
                  dbMode: "warehouse",
                  fromPickup: true,
                });
              }}
              onAccept={(selectedSlips, items, maXe) => {
                const primarySlip = selectedSlips[0];
                setPickupPayload({
                  items,
                  ma_xe: maXe,
                  ma_dt: primarySlip?.ma_dt?.trim() || undefined,
                  ngay_ct: primarySlip?.ngay_ct
                    ? primarySlip.ngay_ct.slice(0, 10)
                    : undefined,
                });
                if (!sttParam) {
                  navToNew();
                }
                showToast(`Đã lấy ${items.length} dòng hàng từ kho.`, "success");
              }}
            />
          </Suspense>
        )}

        {warehouseOverlay && (
          <div className="fixed inset-0 z-[60] bg-white flex flex-col overflow-hidden shadow-2xl">
            <Suspense
              fallback={
                <div className="h-full w-full flex items-center justify-center bg-surface text-xs text-neutral-500 gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-primary-600" />
                  <span>Đang tải phiếu kho...</span>
                </div>
              }
            >
              {(() => {
                const overlayMaCt: "X1" | "N5" =
                  (
                    warehouseOverlay.voucher?.ma_ct ||
                    warehouseOverlay.maCt ||
                    activeMaCt
                  )
                    .trim()
                    .toUpperCase() === "N5"
                    ? "N5"
                    : "X1";
                return (
                  <VoucherForm
                    key={`wh-overlay:${overlayMaCt}:${warehouseOverlay.mode}:${warehouseOverlay.stt || "new"}`}
                    stt={warehouseOverlay.stt}
                    mode={warehouseOverlay.mode}
                    voucherMode="warehouse"
                    maCt={overlayMaCt}
                    voucher={warehouseOverlay.voucher || null}
                    initialInherited={warehouseOverlay.initialInherited}
                    onBack={() => {
                      setWarehouseOverlay(null);
                    }}
                    onPrint={() => {}}
                    onViewDebt={(dt) => handleOpenDebt(dt)}
                    onViewDebtReconciliation={(dt) => handleOpenDebtRecon(dt)}
                    onOpenPickup={() => {}}
                    onSaveSuccess={(savedStt, savedVoucher) =>
                      handleWarehouseOverlaySaveSuccess(
                        savedStt,
                        savedVoucher,
                        warehouseOverlay,
                        overlayMaCt,
                      )
                    }
                  />
                );
              })()}
            </Suspense>
          </div>
        )}

        {isDebtOpen && (
          <Suspense fallback={null}>
            <DebtPanel
              isOpen={isDebtOpen}
              onClose={() => setIsDebtOpen(false)}
              maDt={debtMaDt}
              onVoucherSaved={(savedStt, savedVoucher) => {
                if (savedVoucher && voucherMode !== "warehouse") {
                  optimisticUpsertVoucher(savedVoucher, false);
                } else {
                  if (savedStt) invalidatePrintCache(savedStt);
                  refresh({ silent: vouchers.length > 0 });
                }
                showToast("Đã cập nhật chứng từ từ sổ công nợ.", "success");
              }}
            />
          </Suspense>
        )}

        {isDebtReconOpen && (
          <Suspense fallback={null}>
            <DebtReconciliationPanel
              isOpen={isDebtReconOpen}
              onClose={() => setIsDebtReconOpen(false)}
              maDt={debtMaDt}
              onVoucherSaved={(savedStt, savedVoucher) => {
                if (savedVoucher && voucherMode !== "warehouse") {
                  optimisticUpsertVoucher(savedVoucher, false);
                } else {
                  if (savedStt) invalidatePrintCache(savedStt);
                  refresh({ silent: vouchers.length > 0 });
                }
                showToast(
                  "Đã cập nhật chứng từ từ đối chiếu công nợ chi tiết.",
                  "success",
                );
              }}
            />
          </Suspense>
        )}

        {isShortcutsOpen && (
          <Suspense fallback={null}>
            <ShortcutsDialog
              isOpen={isShortcutsOpen}
              onClose={() => setIsShortcutsOpen(false)}
            />
          </Suspense>
        )}
      </div>

      {isPrintOpen && (
        <Suspense fallback={null}>
          <PrintPreview
            isOpen={isPrintOpen}
            onClose={() => {
              setIsPrintOpen(false);
              pendingClearMarkedRef.current = false;
            }}
            onPrintComplete={() => {
              if (pendingClearMarkedRef.current) {
                pendingClearMarkedRef.current = false;
                setMarked(new Set());
              }
            }}
            onError={(msg) => showToast(msg, "error")}
            stts={printStts}
            inGia={printInGia ?? printPrice}
            copies={printCopies}
            mode={printMode}
            dbMode={apiDbMode}
          />
        </Suspense>
      )}
    </>
  );
}

export default App;
