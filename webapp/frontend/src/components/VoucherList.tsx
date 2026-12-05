import React, { useRef, useState } from "react";
import { Info } from "lucide-react";
import {
  VoucherHeader,
  VoucherDetail,
  VoucherPagination,
  VoucherFilterParams,
  VoucherSummaryTotals,
  VoucherMode,
} from "../types/voucher";
import { DetailGrid } from "./DetailGrid";
import { SplitPaneDivider } from "./ui/SplitPaneDivider";
import { PaginationBar } from "./ui/PaginationBar";
import { useSplitPane } from "../hooks/useSplitPane";
import { useIsMobile } from "../hooks/useViewport";
import { formatCurrency } from "../lib/format";
import { useMasterGridNav } from "./voucher-list/useMasterGridNav";
import { VoucherListMobile } from "./voucher-list/VoucherListMobile";
import { VoucherListDesktopTable } from "./voucher-list/VoucherListDesktopTable";

const SPLIT_STORAGE_KEY = "voucherList.splitRatio";
const DEFAULT_SPLIT_RATIO = 0.54;

interface VoucherListProps {
  vouchers: VoucherHeader[];
  pagination: VoucherPagination;
  summary?: VoucherSummaryTotals;
  filters?: VoucherFilterParams;
  loading: boolean;
  selectedStt: string | null;
  flashStt?: string | null;
  markedStts?: Set<string>;
  detailItems: VoucherDetail[];
  detailLoading?: boolean;
  debtAmount?: number | null;
  voucherMode?: VoucherMode;
  onSelectStt: (stt: string) => void;
  onEditVoucher?: (stt: string) => void;
  onDeleteVoucher?: (v: VoucherHeader) => void;
  onToggleMark?: (stt: string) => void;
  onToggleSelectAll?: (selectAll: boolean) => void;
  onOpenFilter: () => void;
  onOpenPrint: (stt: string | string[]) => void;
  onOpenPreview?: (stt: string | string[]) => void;
  onOpenPickup?: () => void;
  onOpenDebt?: (maDt: string) => void;
  onOpenDebtReconciliation?: (maDt: string) => void;
  onRefresh: () => void;
  onChangePage: (page: number) => void;
}

export const VoucherList: React.FC<VoucherListProps> = React.memo(
  ({
    vouchers,
    pagination,
    summary,
    loading,
    selectedStt,
    flashStt,
    markedStts,
    detailItems,
    detailLoading = false,
    debtAmount,
    voucherMode = "sales",
    onSelectStt,
    onEditVoucher,
    onDeleteVoucher,
    onToggleMark,
    onToggleSelectAll,
    onOpenPrint,
    onOpenPreview,
    onOpenDebt,
    onOpenDebtReconciliation,
    onChangePage,
  }) => {
    const isMobile = useIsMobile();
    const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
    const isWarehouse = voucherMode === "warehouse";
    const activeVoucher =
      vouchers.find((v) => v.stt === selectedStt) ||
      vouchers[vouchers.length - 1];
    const detailCurrency = activeVoucher?.ma_tte || "VND";

    const {
      containerRef: rootContainerRef,
      splitRatio,
      isDraggingSplit,
      handleSplitterPointerDown,
      resetSplitRatio,
    } = useSplitPane({
      storageKey: SPLIT_STORAGE_KEY,
      defaultRatio: DEFAULT_SPLIT_RATIO,
    });

    const masterScrollRef = useRef<HTMLDivElement | null>(null);
    const masterHeadRef = useRef<HTMLTableSectionElement | null>(null);
    const detailSectionRef = useRef<HTMLElement | null>(null);
    const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({});

    const {
      userSelectedSttRef,
      ensureRowVisible,
      handleMasterCellCopy,
      handleMasterCellKeyDown,
      handleMasterCellFocus,
    } = useMasterGridNav({
      vouchers,
      loading,
      selectedStt,
      onSelectStt,
      masterScrollRef,
      masterHeadRef,
      detailSectionRef,
      rowRefs,
    });

    const allVisibleMarked =
      vouchers.length > 0 &&
      Boolean(markedStts && vouchers.every((v) => markedStts.has(v.stt)));

    if (isMobile) {
      return (
        <VoucherListMobile
          vouchers={vouchers}
          pagination={pagination}
          summary={summary}
          loading={loading}
          selectedStt={selectedStt}
          flashStt={flashStt}
          markedStts={markedStts}
          allVisibleMarked={allVisibleMarked}
          isWarehouse={isWarehouse}
          activeVoucher={activeVoucher}
          detailItems={detailItems}
          detailLoading={detailLoading}
          detailCurrency={detailCurrency}
          debtAmount={debtAmount}
          mobileDetailOpen={mobileDetailOpen}
          setMobileDetailOpen={setMobileDetailOpen}
          userSelectedSttRef={userSelectedSttRef}
          onSelectStt={onSelectStt}
          onEditVoucher={onEditVoucher}
          onDeleteVoucher={onDeleteVoucher}
          onToggleMark={onToggleMark}
          onToggleSelectAll={onToggleSelectAll}
          onOpenPrint={onOpenPrint}
          onOpenPreview={onOpenPreview}
          onOpenDebt={onOpenDebt}
          onOpenDebtReconciliation={onOpenDebtReconciliation}
          onChangePage={onChangePage}
        />
      );
    }

    return (
      <div
        ref={rootContainerRef}
        className={`flex flex-col h-full w-full bg-surface min-h-0 ${
          isDraggingSplit ? "select-none cursor-row-resize" : ""
        }`}
      >
        <VoucherListDesktopTable
          vouchers={vouchers}
          loading={loading}
          isWarehouse={isWarehouse}
          selectedStt={selectedStt}
          flashStt={flashStt}
          markedStts={markedStts}
          allVisibleMarked={allVisibleMarked}
          splitRatio={splitRatio}
          masterScrollRef={masterScrollRef}
          masterHeadRef={masterHeadRef}
          rowRefs={rowRefs}
          userSelectedSttRef={userSelectedSttRef}
          onSelectStt={onSelectStt}
          onEditVoucher={onEditVoucher}
          onToggleMark={onToggleMark}
          onToggleSelectAll={onToggleSelectAll}
          ensureRowVisible={ensureRowVisible}
          handleMasterCellFocus={handleMasterCellFocus}
          handleMasterCellKeyDown={handleMasterCellKeyDown}
          handleMasterCellCopy={handleMasterCellCopy}
        />

        <SplitPaneDivider
          onPointerDown={handleSplitterPointerDown}
          onDoubleClick={resetSplitRatio}
          leftContent={
            <>
              <div className="flex items-center justify-center w-4 h-4 rounded-full bg-info-100 text-primary-700 shrink-0">
                <Info className="w-2.5 h-2.5" />
              </div>
              <span className="font-semibold text-xs text-neutral-800 truncate">
                {activeVoucher?.so_ct ? (
                  <span className="font-mono text-neutral-600 mr-1.5">
                    [{activeVoucher.so_ct}]
                  </span>
                ) : null}
                Khách hàng:{" "}
                <span className="text-primary-700 font-mono">
                  {activeVoucher?.ma_dt || "—"}
                </span>
                {activeVoucher?.ten_dt ? ` - ${activeVoucher.ten_dt}` : ""}
              </span>
              {!isWarehouse && (
                <>
                  <span className="text-neutral-400">||</span>
                  <span className="text-xs text-neutral-600 shrink-0">
                    Dư nợ tài khoản:
                  </span>
                  {activeVoucher?.ma_dt && onOpenDebt ? (
                    <button
                      type="button"
                      onClick={() => onOpenDebt(activeVoucher.ma_dt)}
                      title="Xem sổ chi tiết công nợ khách hàng (Ctrl+Shift+E)"
                      className="px-1.5 py-0 rounded bg-tertiary-100 hover:bg-tertiary-200 border border-tertiary-200 text-tertiary-700 font-mono font-bold text-xs tabular-nums shrink-0 cursor-pointer transition-colors"
                    >
                      {debtAmount != null
                        ? `${formatCurrency(debtAmount, "VND")} ₫`
                        : "—"}
                    </button>
                  ) : (
                    <span className="px-1.5 py-0 rounded bg-tertiary-100 border border-tertiary-200 text-tertiary-600 font-mono font-bold text-xs tabular-nums shrink-0">
                      {debtAmount != null
                        ? `${formatCurrency(debtAmount, "VND")} ₫`
                        : "—"}
                    </span>
                  )}
                  {activeVoucher?.ma_dt && onOpenDebtReconciliation && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDebtReconciliation(activeVoucher.ma_dt)
                      }
                      title="Đối chiếu công nợ chi tiết hàng hóa (Ctrl+Shift+H)"
                      className="px-1.5 py-0 rounded bg-primary-50 hover:bg-primary-100 border border-primary-200 text-primary-800 font-semibold text-[11px] shrink-0 cursor-pointer transition-colors"
                    >
                      Đối chiếu CT
                    </button>
                  )}
                </>
              )}
              {markedStts && markedStts.size > 0 && (
                <span className="px-1.5 py-0 rounded bg-amber-100 border border-amber-300 text-amber-800 font-semibold text-[11px] shrink-0">
                  Đã chọn: {markedStts.size}
                </span>
              )}
            </>
          }
          rightContent={
            <>
              {!isWarehouse && summary && pagination.total_records > 0 && (
                <span
                  className="hidden lg:inline-flex items-center gap-1 text-[11px] text-neutral-700 bg-white/80 px-2 py-0 rounded border border-neutral-300"
                  title="Tổng cộng thanh toán theo bộ lọc hiện tại"
                >
                  <span className="text-neutral-500">Tổng lọc:</span>
                  <span className="font-mono font-bold text-primary-800 tabular-nums">
                    {formatCurrency(
                      summary.total_ttien0 || summary.total_ttien_nt0,
                      "VND",
                    )}{" "}
                    ₫
                  </span>
                </span>
              )}
              <PaginationBar
                page={pagination.page}
                totalPages={pagination.total_pages}
                hasNext={pagination.has_next}
                loading={loading}
                onChangePage={onChangePage}
              />
            </>
          }
        />

        {/* Detail Section */}
        <section
          ref={detailSectionRef}
          className="flex-1 flex flex-col min-h-[120px] bg-white overflow-hidden relative"
        >
          {detailLoading && (
            <div
              className="absolute top-0 inset-x-0 z-20 h-0.5 bg-primary-200 overflow-hidden pointer-events-none"
              aria-label="Đang tải chi tiết chứng từ"
            >
              <div className="h-full w-1/3 bg-primary-600 animate-pulse" />
            </div>
          )}
          <div
            className={`flex-1 overflow-auto table-sticky-header transition-opacity duration-100 ${
              detailLoading ? "opacity-60" : "opacity-100"
            }`}
          >
            <DetailGrid
              items={detailItems}
              currency={detailCurrency}
              voucherMode={voucherMode}
              maCt={
                activeVoucher?.ma_ct || (voucherMode === "return" ? "N5" : "X1")
              }
              embedded
            />
          </div>
        </section>
      </div>
    );
  },
);

VoucherList.displayName = "VoucherList";
