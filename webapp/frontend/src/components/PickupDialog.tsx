import React, { useRef, useState } from "react";
import { PickupItem, PickupSlip } from "../types/pickup";
import { useIsMobile } from "../hooks/useViewport";
import { Minimize2, RefreshCw, Search, Square, X } from "lucide-react";
import { PickupMasterTable } from "./pickup/PickupMasterTable";
import { PickupDetailTable } from "./pickup/PickupDetailTable";
import { PickupFooter } from "./pickup/PickupFooter";
import { PickupMobileTabs, PickupMobileView } from "./pickup/PickupMobileView";
import { usePickupData } from "./pickup/usePickupData";
import { usePickupHotkeys } from "./pickup/usePickupHotkeys";

interface PickupDialogProps {
  isOpen: boolean;
  isSuspended?: boolean;
  maCt?: "X1" | "N5";
  onClose: () => void;
  maDt?: string;
  ngayCt?: string;
  onAccept: (selectedSlips: PickupSlip[], items: any[], maXe?: string) => void;
  onCreateWarehouseSlip?: () => void;
  onEditWarehouseSlip?: (
    stt: string,
    preview?: { slip?: PickupSlip; items?: PickupItem[] },
  ) => void;
  onDeleteWarehouseSlip?: (slip: PickupSlip) => void;
  hiddenStts?: Set<string>;
  optimisticSlip?: { slip: PickupSlip; items: PickupItem[]; version: number } | null;
  refreshTrigger?: number;
  focusStt?: string | null;
}

/**
 * Chọn Phiếu Xuất / Nhập Lại Kho (ctbhch — KH_2014).
 */
export const PickupDialog: React.FC<PickupDialogProps> = ({
  isOpen,
  isSuspended = false,
  maCt = "X1",
  onClose,
  maDt,
  ngayCt,
  onAccept,
  onCreateWarehouseSlip,
  onEditWarehouseSlip,
  onDeleteWarehouseSlip,
  hiddenStts,
  optimisticSlip = null,
  refreshTrigger = 0,
  focusStt = null,
}) => {
  const isMobile = useIsMobile();
  const [mobileTab, setMobileTab] = useState<"slips" | "items">("slips");
  const [isMaximized, setIsMaximized] = useState(false);

  const effectiveMaCt: "X1" | "N5" = maCt === "N5" ? "N5" : "X1";
  const isReturn = effectiveMaCt === "N5";

  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const masterScrollRef = useRef<HTMLDivElement | null>(null);
  const masterHeadRef = useRef<HTMLTableSectionElement | null>(null);
  const masterRowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});
  const masterActiveColRef = useRef<number>(2);
  const detailSectionRef = useRef<HTMLElement | null>(null);
  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const detailHeadRef = useRef<HTMLTableSectionElement | null>(null);
  const detailRowRefs = useRef<Record<number, HTMLTableRowElement | null>>({});
  const prevFocusRef = useRef<HTMLElement | null>(null);

  const {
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
  } = usePickupData({
    isOpen,
    effectiveMaCt,
    isReturn,
    maDt,
    ngayCt,
    hiddenStts,
    optimisticSlip,
    refreshTrigger,
    focusStt,
    prevFocusRef,
    onAccept,
    onClose,
  });

  const {
    handleCellCopy,
    handleMasterCellKeyDown,
    handleDetailCellKeyDown,
  } = usePickupHotkeys({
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
  });

  if (!isOpen) return null;

  const allSelected =
    filteredSlips.length > 0 &&
    filteredSlips.every((s) => selectedStts.has(s.stt));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-4 bg-neutral-900/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={isReturn ? "Chọn phiếu nhập lại kho" : "Chọn phiếu xuất kho"}
    >
      <div
        ref={containerRef}
        className={`flex flex-col w-full bg-white rounded-none md:rounded-xl shadow-2xl border-0 md:border border-neutral-300 overflow-hidden transition-all animate-in fade-in zoom-in-95 pt-safe md:pt-0 ${
          isMaximized
            ? "md:max-w-[98vw] h-[100dvh] md:h-[96vh]"
            : "md:max-w-6xl h-[100dvh] md:h-full md:max-h-[92vh]"
        }`}
      >
        <header
          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 md:px-4 py-2 text-white border-b shrink-0 ${
            isReturn
              ? "bg-gradient-to-r from-amber-900 via-amber-800 to-neutral-900 border-amber-900"
              : "bg-gradient-to-r from-primary-900 via-primary-800 to-neutral-900 border-primary-900"
          }`}
        >
          <div className="flex items-center space-x-2 shrink-0 min-w-0">
            <div className="w-2 h-2 rounded-full bg-secondary-300 shrink-0" />
            <h1 className="text-xs sm:text-sm font-bold tracking-wide uppercase text-white truncate">
              {isReturn ? "Chọn Phiếu Nhập Lại Kho (N5)" : "Chọn Phiếu Xuất Kho"}
            </h1>
            {isReturn && (
              <span className="hidden sm:inline-block text-[11px] font-medium px-2 py-0.5 rounded bg-white/15 text-amber-100 border border-white/20">
                Tháng {monthBounds.label} · Tất cả KH
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto justify-end">
            <div className="relative flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-neutral-300 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Lọc số phiếu / KH..."
                aria-label={
                  isReturn
                    ? "Lọc nhanh phiếu nhập lại kho"
                    : "Lọc nhanh phiếu xuất kho"
                }
                className="h-9 md:h-6 w-full sm:w-56 pl-7 pr-6 rounded bg-white/15 text-white placeholder-neutral-300 border border-white/20 text-xs outline-none focus:bg-white/20 focus:border-white/50"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa từ khóa lọc"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-neutral-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <span className="text-[11px] text-neutral-300 font-mono bg-white/10 px-2 py-0.5 rounded border border-white/10 hidden md:inline-block shrink-0">
              Esc: Đóng
            </span>
            <button
              onClick={() => void loadSlips(activeStt)}
              disabled={loading}
              className="p-1 text-neutral-300 hover:text-white hover:bg-white/10 rounded transition-colors w-9 h-9 md:w-6 md:h-6 flex items-center justify-center cursor-pointer shrink-0"
              title="Làm mới"
              type="button"
            >
              <RefreshCw
                className={`w-4 h-4 md:w-3.5 md:h-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </button>
            <div className="flex items-center space-x-1 shrink-0">
              <button
                onClick={() => setIsMaximized((prev) => !prev)}
                className="hidden md:flex p-1 text-neutral-300 hover:text-white hover:bg-white/10 rounded transition-colors w-6 h-6 items-center justify-center cursor-pointer"
                title={isMaximized ? "Thu gọn" : "Phóng to"}
                type="button"
              >
                {isMaximized ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Square className="w-3 h-3" />
                )}
              </button>
              <button
                onClick={onClose}
                className="p-1 text-neutral-200 hover:text-white hover:bg-danger-600 rounded transition-colors w-9 h-9 md:w-6 md:h-6 flex items-center justify-center ml-0.5 cursor-pointer"
                title="Đóng (Esc)"
                type="button"
                aria-label="Đóng"
              >
                <X className="w-5 h-5 md:w-4 md:h-4" />
              </button>
            </div>
          </div>
        </header>

        {isMobile && (
          <PickupMobileTabs
            mobileTab={mobileTab}
            setMobileTab={setMobileTab}
            slipsCount={filteredSlips.length}
            itemsCount={activeItems.length}
          />
        )}

        <main className="flex-1 flex flex-col overflow-hidden p-2.5 md:p-3 gap-2.5 md:gap-3 bg-neutral-100/70">
          {errorMsg && (
            <div
              role="alert"
              className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded bg-danger-50 border border-danger-300 text-danger-800 text-xs"
            >
              <span className="font-medium truncate">{errorMsg}</span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    void loadSlips(activeStt);
                  }}
                  className="px-2 py-0.5 rounded bg-white hover:bg-danger-100 border border-danger-300 text-danger-700 font-semibold text-[11px] cursor-pointer"
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="p-0.5 text-danger-600 hover:text-danger-800 cursor-pointer"
                  title="Đóng thông báo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {isMobile ? (
            <PickupMobileView
              mobileTab={mobileTab}
              setMobileTab={setMobileTab}
              filteredSlips={filteredSlips}
              selectedStts={selectedStts}
              activeStt={activeStt}
              activeItems={activeItems}
              allSelected={allSelected}
              loading={loading}
              loadingDetail={loadingDetail}
              onSelectAll={selectAll}
              onDeselectAll={deselectAll}
              onSetActiveStt={setActiveStt}
              onToggleSelect={toggleSelect}
            />
          ) : (
            <>
              <PickupMasterTable
                filteredSlips={filteredSlips}
                totalSlipsCount={slips.length}
                selectedStts={selectedStts}
                activeStt={activeStt}
                allSelected={allSelected}
                loading={loading}
                isReturn={isReturn}
                searchQuery={searchQuery}
                masterScrollRef={masterScrollRef}
                masterHeadRef={masterHeadRef}
                masterRowRefs={masterRowRefs}
                masterActiveColRef={masterActiveColRef}
                onSelectAll={selectAll}
                onDeselectAll={deselectAll}
                onSetActiveStt={setActiveStt}
                onToggleSelect={toggleSelect}
                onCellKeyDown={handleMasterCellKeyDown}
                onCellCopy={handleCellCopy}
              />

              <PickupDetailTable
                activeItems={activeItems}
                activeDetailRow={activeDetailRow}
                loadingDetail={loadingDetail}
                detailSectionRef={detailSectionRef}
                detailScrollRef={detailScrollRef}
                detailHeadRef={detailHeadRef}
                detailRowRefs={detailRowRefs}
                onSetActiveDetailRow={setActiveDetailRow}
                onCellKeyDown={handleDetailCellKeyDown}
                onCellCopy={handleCellCopy}
              />
            </>
          )}
        </main>

        <PickupFooter
          selectedCount={selectedStts.size}
          filteredCount={filteredSlips.length}
          totalSlipsCount={slips.length}
          activeItemsCount={activeItems.length}
          activeSlipTotalSheets={activeSlipTotalSheets}
          activeStt={activeStt}
          slips={slips}
          activeItems={activeItems}
          isReturn={isReturn}
          cancelBtnRef={cancelBtnRef}
          onCreateWarehouseSlip={onCreateWarehouseSlip}
          onEditWarehouseSlip={onEditWarehouseSlip}
          onDeleteWarehouseSlip={onDeleteWarehouseSlip}
          onClose={onClose}
          onAccept={handleAccept}
        />
      </div>
    </div>
  );
};
