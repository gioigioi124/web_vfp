import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, ChevronRight } from "lucide-react";
import { DebtLedgerData, DebtLedgerEntry } from "../../types/debt";
import { formatDate } from "../../lib/format";
import { arrowDir, handleExcelMouseDown, selectAllLater } from "../ui/excelCell";
import { useVirtualExcelGrid } from "../ui/useVirtualExcelGrid";
import { useIsMobile } from "../../hooks/useViewport";
import {
  DEBT_SUMMARY_CARD_CLASSES,
  DEBT_SUMMARY_ROW_CLASSES,
  formatSpaceNumber,
} from "./debtUtils";

interface GridRowData {
  key: string;
  rowHead: string;
  maCt: string;
  ngay: string;
  soCt: string;
  dienGiai: string;
  psTang: string;
  psGiam: string;
  luyKe: string;
  entry?: DebtLedgerEntry;
  isMarked?: boolean;
  isSummary?: boolean;
  rowClassName?: string;
  maCtClassName?: string;
  soCtClassName?: string;
  dienGiaiClassName?: string;
  psTangClassName?: string;
  psGiamClassName?: string;
  luyKeClassName?: string;
}

export interface DebtLedgerTableProps {
  ledger: DebtLedgerData | null;
  entries: DebtLedgerEntry[];
  loading: boolean;
  inputMaDt: string;
  selectedRowKey: string | null;
  gridScrollRef: React.MutableRefObject<HTMLDivElement | null>;
  gridHeadRef: React.MutableRefObject<HTMLTableSectionElement | null>;
  tableRef: React.MutableRefObject<HTMLTableElement | null>;
  onSelectRowKey: (key: string) => void;
  onOpenEntryVoucher: (entry: DebtLedgerEntry) => void;
}

const MOBILE_PAGE_SIZE = 60;

interface LedgerGridRowProps {
  row: GridRowData;
  isSelected: boolean;
  vrowIndex?: number;
  onSelectRowKey: (key: string) => void;
  onOpenEntryVoucher: (entry: DebtLedgerEntry) => void;
  onCellKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    vrowIndex: number,
  ) => void;
  onCellCopy: (e: React.ClipboardEvent<HTMLInputElement>) => void;
}

const LedgerGridRow = React.memo<LedgerGridRowProps>(
  ({
    row,
    isSelected,
    vrowIndex,
    onSelectRowKey,
    onOpenEntryVoucher,
    onCellKeyDown,
    onCellCopy,
  }) => {
    const boldSummary = row.isSummary ? "font-bold text-primary-950" : "";

    const handleMouseDown = (e: React.MouseEvent<HTMLInputElement>) =>
      handleExcelMouseDown(e, "select");

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      onSelectRowKey(row.key);
      e.currentTarget.select();
      selectAllLater(e.currentTarget);
    };

    const handleDoubleClick = () => {
      if (row.entry) onOpenEntryVoucher(row.entry);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      onCellKeyDown(e, vrowIndex ?? -1);
    };

    return (
      <tr
        data-grid-row="true"
        data-row-key={row.key}
        data-vrow={vrowIndex}
        onClick={() => onSelectRowKey(row.key)}
        onDoubleClick={handleDoubleClick}
        title={
          row.entry
            ? "Nhấp đúp hoặc nhấn Enter / F3 để xem hóa đơn"
            : undefined
        }
        className={
          isSelected
            ? "xl-row-active"
            : row.isMarked
              ? "xl-row-marked"
              : row.rowClassName || undefined
        }
      >
        <td className="xl-rowhead font-mono">{row.rowHead}</td>
        <td className="xl-cell">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.maCt}
            className={`xl-input text-center font-mono grid-cell-input ${
              row.maCtClassName || "font-medium text-neutral-600"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.ngay}
            className="xl-input text-center font-mono text-neutral-700 grid-cell-input"
          />
        </td>
        <td className="xl-cell">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.soCt}
            className={`xl-input font-mono font-semibold grid-cell-input ${
              row.soCtClassName || "text-primary-700"
            }`}
          />
        </td>
        <td className="xl-cell min-w-[260px]">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.dienGiai}
            title={row.dienGiai}
            className={`xl-input text-black truncate grid-cell-input ${
              row.dienGiaiClassName || boldSummary
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.psTang}
            className={`xl-input text-right font-mono pr-3 grid-cell-input ${
              row.psTangClassName ||
              (row.isSummary
                ? "font-bold text-primary-950"
                : "font-medium text-neutral-900")
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.psGiam}
            className={`xl-input text-right font-mono pr-3 grid-cell-input ${
              row.psGiamClassName || "text-neutral-700"
            }`}
          />
        </td>
        <td className="xl-cell bg-neutral-50/40">
          <input
            type="text"
            readOnly
            data-mode="select"
            onMouseDown={handleMouseDown}
            onFocus={handleFocus}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onCopy={onCellCopy}
            value={row.luyKe}
            className={`xl-input text-right font-mono pr-3 grid-cell-input ${
              row.luyKeClassName || "font-semibold text-primary-900"
            }`}
          />
        </td>
      </tr>
    );
  },
);

LedgerGridRow.displayName = "LedgerGridRow";

export const DebtLedgerTable: React.FC<DebtLedgerTableProps> = ({
  ledger,
  entries,
  loading,
  inputMaDt,
  selectedRowKey,
  gridScrollRef,
  gridHeadRef,
  tableRef,
  onSelectRowKey,
  onOpenEntryVoucher,
}) => {
  const isMobile = useIsMobile();
  const [mobileLimit, setMobileLimit] = useState<number>(MOBILE_PAGE_SIZE);

  useEffect(() => {
    setMobileLimit(MOBILE_PAGE_SIZE);
  }, [entries]);

  const openingRow: GridRowData = useMemo(
    () => ({
      key: "opening",
      rowHead: "—",
      maCt: "",
      ngay: "",
      soCt: "",
      dienGiai: "Dư đầu kỳ",
      psTang:
        ledger && ledger.du_dau_tang !== 0
          ? formatSpaceNumber(ledger.du_dau_tang)
          : "",
      psGiam:
        ledger && ledger.du_dau_giam !== 0
          ? formatSpaceNumber(ledger.du_dau_giam)
          : "",
      luyKe: ledger ? formatSpaceNumber(ledger.du_dau) : "",
      isSummary: true,
      rowClassName: DEBT_SUMMARY_ROW_CLASSES.opening,
      dienGiaiClassName: "font-bold text-primary-950",
      psTangClassName: "font-bold text-primary-950",
      psGiamClassName:
        ledger && ledger.du_dau_giam !== 0
          ? "font-bold text-emerald-700"
          : "font-bold text-slate-700",
      luyKeClassName:
        ledger && Math.round(ledger.du_dau) <= 0
          ? "font-bold text-emerald-700"
          : "font-bold text-primary-950",
    }),
    [ledger],
  );

  const periodRow: GridRowData = useMemo(
    () => ({
      key: "period",
      rowHead: "Σ",
      maCt: "",
      ngay: "",
      soCt: "",
      dienGiai: "Phát sinh trong kỳ",
      psTang: ledger ? formatSpaceNumber(ledger.tong_ps_tang) : "0",
      psGiam: ledger ? formatSpaceNumber(ledger.tong_ps_giam) : "0",
      luyKe: "",
      isSummary: true,
      rowClassName: DEBT_SUMMARY_ROW_CLASSES.period,
      dienGiaiClassName: "font-bold text-amber-950",
      psTangClassName: "font-bold text-amber-950",
      psGiamClassName:
        ledger && ledger.tong_ps_giam !== 0
          ? "font-bold text-emerald-700"
          : "font-bold text-slate-700",
      luyKeClassName: "font-bold text-slate-500",
    }),
    [ledger],
  );

  const closingRow: GridRowData = useMemo(
    () => ({
      key: "closing",
      rowHead: "≡",
      maCt: "",
      ngay: "",
      soCt: "",
      dienGiai: "Dư cuối kỳ",
      psTang: ledger ? formatSpaceNumber(ledger.du_cuoi_tang) : "0",
      psGiam: ledger ? formatSpaceNumber(ledger.du_cuoi_giam) : "0",
      luyKe: ledger ? formatSpaceNumber(ledger.du_cuoi) : "0",
      isSummary: true,
      rowClassName: DEBT_SUMMARY_ROW_CLASSES.closing,
      dienGiaiClassName: "font-bold uppercase text-primary-950",
      psTangClassName:
        ledger && ledger.du_cuoi_tang > 0
          ? "font-bold text-primary-950"
          : "font-bold text-slate-600",
      psGiamClassName:
        ledger && ledger.du_cuoi_giam > 0
          ? "font-bold text-emerald-800"
          : "font-bold text-slate-600",
      luyKeClassName:
        ledger && Math.round(ledger.du_cuoi) <= 0
          ? "font-bold text-emerald-800"
          : "font-bold text-primary-950",
    }),
    [ledger],
  );

  const hasDetailList =
    !loading &&
    (inputMaDt.trim() !== "" || ledger !== null) &&
    entries.length > 0;

  const flatRows = useMemo<GridRowData[]>(() => {
    const rows: GridRowData[] = [openingRow];
    if (!hasDetailList) return rows;

    let runningBalance = ledger ? Number(ledger.du_dau || 0) : 0;
    for (let rowIdx = 0; rowIdx < entries.length; rowIdx++) {
      const entry = entries[rowIdx];
      const isCreditRow = entry.ps_giam > 0 && entry.ps_tang === 0;
      const maCtUpper = (entry.ma_ct || "").trim().toUpperCase();
      const isDrillable = Boolean(
        entry.stt && (maCtUpper === "X1" || maCtUpper === "N5"),
      );
      runningBalance =
        entry.luy_ke !== undefined
          ? Number(entry.luy_ke)
          : runningBalance +
            (Number(entry.ps_tang) || 0) -
            (Number(entry.ps_giam) || 0);
      const roundedRunning = Math.round(runningBalance);
      const isSettled = roundedRunning === 0;
      const isOverpaid = roundedRunning < 0;

      rows.push({
        key: `entry-${rowIdx}`,
        entry,
        rowHead: String(rowIdx + 1),
        maCt: isDrillable ? `${maCtUpper} ↗` : entry.ma_ct || "",
        ngay: formatDate(entry.ngay_ct),
        soCt: entry.so_ct || "",
        dienGiai: entry.dien_giai || "",
        psTang: entry.ps_tang !== 0 ? formatSpaceNumber(entry.ps_tang) : "",
        psGiam: entry.ps_giam !== 0 ? formatSpaceNumber(entry.ps_giam) : "",
        luyKe: formatSpaceNumber(runningBalance),
        isMarked: isCreditRow,
        maCtClassName: isDrillable
          ? "font-bold text-primary-700"
          : isCreditRow
            ? "font-bold text-amber-700"
            : "font-medium text-neutral-600",
        soCtClassName: isDrillable
          ? "text-primary-700 cursor-pointer"
          : isCreditRow
            ? "text-emerald-700"
            : "text-primary-700",
        psGiamClassName:
          entry.ps_giam !== 0 ? "font-bold text-emerald-700" : "text-neutral-700",
        luyKeClassName: isSettled
          ? "font-bold text-emerald-700 bg-emerald-50/70"
          : isOverpaid
            ? "font-semibold text-emerald-700"
            : "font-semibold text-primary-900",
      });
    }

    return rows;
  }, [entries, hasDetailList, ledger, openingRow]);

  const flatRowsRef = useRef(flatRows);
  flatRowsRef.current = flatRows;

  const {
    startIndex,
    endIndex,
    topSpacerHeight,
    bottomSpacerHeight,
    handleCellKeyDown: baseHandleCellKeyDown,
    handleCellCopy,
    navigateToCell,
  } = useVirtualExcelGrid({
    totalRows: flatRows.length,
    scrollContainerRef: gridScrollRef,
    estimatedRowHeight: 25,
    overscan: 12,
    threshold: 80,
    onSelectRow: useCallback(
      (rowIndex: number) => {
        const r = flatRowsRef.current[rowIndex];
        if (r) onSelectRowKey(r.key);
      },
      [onSelectRowKey],
    ),
    onEnterRow: useCallback(
      (rowIndex: number) => {
        const r = flatRowsRef.current[rowIndex];
        if (r?.entry) onOpenEntryVoucher(r.entry);
      },
      [onOpenEntryVoucher],
    ),
  });

  const focusFooterCell = useCallback(
    (footerKey: "period" | "closing", colIdx: number) => {
      const tr = tableRef.current?.querySelector<HTMLTableRowElement>(
        `tfoot tr[data-row-key="${footerKey}"]`,
      );
      if (!tr) return;
      onSelectRowKey(footerKey);
      const td = tr.children[colIdx] as HTMLElement | undefined;
      const inp =
        td?.querySelector<HTMLInputElement>("input.xl-input") ||
        tr.querySelector<HTMLInputElement>("input.xl-input");
      if (inp) {
        inp.focus({ preventScroll: true });
        inp.select();
      }
    },
    [onSelectRowKey, tableRef],
  );

  const handleBodyCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, rowIndex: number) => {
      if (rowIndex < 0) return;
      const dir = arrowDir(e.key);
      const tr = e.currentTarget.closest("tr");
      const td = e.currentTarget.closest("td");
      const colIdx = tr && td ? Array.from(tr.children).indexOf(td) : 1;

      if (dir === "down" && rowIndex === flatRowsRef.current.length - 1) {
        e.preventDefault();
        e.stopPropagation();
        focusFooterCell("period", colIdx);
        return;
      }
      baseHandleCellKeyDown(e, rowIndex);
    },
    [baseHandleCellKeyDown, focusFooterCell],
  );

  const handleFooterKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, footerPos: "period" | "closing") => {
      const el = e.currentTarget;
      const tr = el.closest("tr");
      const td = el.closest("td");
      const colIdx = tr && td ? Array.from(tr.children).indexOf(td) : 1;
      const dir = arrowDir(e.key);

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        el.blur();
        return;
      }
      if (dir === "up") {
        e.preventDefault();
        e.stopPropagation();
        if (footerPos === "closing") {
          focusFooterCell("period", colIdx);
        } else {
          navigateToCell(flatRowsRef.current.length - 1, colIdx);
        }
        return;
      }
      if (dir === "down") {
        e.preventDefault();
        e.stopPropagation();
        if (footerPos === "period") {
          focusFooterCell("closing", colIdx);
        }
        return;
      }
      if (e.key === "Home" && e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        navigateToCell(0, colIdx);
        return;
      }
      if (dir === "left" || dir === "right" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        if (!tr) return;
        const rowInputs = Array.from(
          tr.querySelectorAll<HTMLInputElement>("input.xl-input:not([disabled])"),
        );
        const idx = rowInputs.indexOf(el);
        if (idx < 0) return;
        const forward = dir === "right" || (e.key === "Tab" && !e.shiftKey);
        const nextIdx = idx + (forward ? 1 : -1);
        if (nextIdx >= 0 && nextIdx < rowInputs.length) {
          rowInputs[nextIdx].focus({ preventScroll: true });
          rowInputs[nextIdx].select();
          return;
        }
        if (e.key === "Tab") {
          if (forward && footerPos === "period") {
            focusFooterCell("closing", 1);
          } else if (!forward && footerPos === "closing") {
            focusFooterCell("period", tr.children.length - 1);
          } else if (!forward && footerPos === "period") {
            navigateToCell(flatRowsRef.current.length - 1, tr.children.length - 1);
          }
        }
      }
    },
    [focusFooterCell, navigateToCell],
  );

  const handlePeriodKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => handleFooterKeyDown(e, "period"),
    [handleFooterKeyDown],
  );

  const handleClosingKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => handleFooterKeyDown(e, "closing"),
    [handleFooterKeyDown],
  );

  if (isMobile) {
    let running = ledger?.du_dau ?? 0;
    const visibleEntries = entries.slice(0, mobileLimit);
    const hasMoreMobile = entries.length > mobileLimit;
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-slate-50 overflow-hidden">
        {ledger && (
          <div className="p-2.5 grid grid-cols-2 gap-2 bg-white border-b border-neutral-200 shrink-0 text-xs">
            <div className={DEBT_SUMMARY_CARD_CLASSES.opening.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.opening.label}>
                Dư đầu kỳ
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.opening.value}>
                {formatSpaceNumber(ledger.du_dau)} ₫
              </div>
            </div>
            <div className={DEBT_SUMMARY_CARD_CLASSES.closing.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.closing.label}>
                Dư cuối kỳ
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.closing.value}>
                {formatSpaceNumber(ledger.du_cuoi)} ₫
              </div>
            </div>
            <div className={DEBT_SUMMARY_CARD_CLASSES.periodDebit.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodDebit.label}>
                PS Tăng (Trong kỳ)
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodDebit.value}>
                +{formatSpaceNumber(ledger.tong_ps_tang)}
              </div>
            </div>
            <div className={DEBT_SUMMARY_CARD_CLASSES.periodCredit.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodCredit.label}>
                PS Giảm (Trong kỳ)
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodCredit.value}>
                -{formatSpaceNumber(ledger.tong_ps_giam)}
              </div>
            </div>
          </div>
        )}

        <div
          className="flex-1 overflow-y-auto p-2.5 space-y-2"
          onScroll={(e) => {
            if (!hasMoreMobile) return;
            const el = e.currentTarget;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 220) {
              setMobileLimit((prev) =>
                Math.min(entries.length, prev + MOBILE_PAGE_SIZE),
              );
            }
          }}
        >
          {loading ? (
            <div className="py-12 text-center text-neutral-400 text-xs">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1.5 text-primary-600" />
              Đang tải sổ chi tiết công nợ...
            </div>
          ) : !inputMaDt.trim() && !ledger ? (
            <div className="py-12 text-center text-neutral-400 italic text-xs">
              Nhập Mã ĐT rồi bấm Tìm kiếm để tra cứu sổ chi tiết công nợ.
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center text-neutral-400 italic text-xs bg-white rounded-xl border border-neutral-200">
              Không có phát sinh trong khoảng thời gian đã chọn.
            </div>
          ) : (
            <>
              {visibleEntries.map((entry, idx) => {
                const rowKey = `entry-${idx}`;
                const maCtUpper = (entry.ma_ct || "").trim().toUpperCase();
                const isDrillable = Boolean(
                  entry.stt && (maCtUpper === "X1" || maCtUpper === "N5"),
                );
                running =
                  entry.luy_ke !== undefined
                    ? Number(entry.luy_ke)
                    : running +
                      (Number(entry.ps_tang) || 0) -
                      (Number(entry.ps_giam) || 0);
                const isCreditRow = entry.ps_giam > 0 && entry.ps_tang === 0;
                return (
                  <div
                    key={rowKey}
                    onClick={() => {
                      onSelectRowKey(rowKey);
                      if (isDrillable) onOpenEntryVoucher(entry);
                    }}
                    className={`bg-white rounded-xl border p-3 shadow-sm ${
                      selectedRowKey === rowKey
                        ? "border-primary-500 ring-1 ring-primary-300"
                        : isCreditRow
                          ? "border-emerald-200 bg-emerald-50/20"
                          : "border-neutral-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                            isDrillable
                              ? "bg-primary-100 text-primary-800"
                              : isCreditRow
                                ? "bg-amber-100 text-amber-800"
                                : "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {maCtUpper}
                        </span>
                        <span className="font-mono font-bold text-xs text-primary-800">
                          {entry.so_ct || "—"}
                        </span>
                        {isDrillable && (
                          <ChevronRight className="w-3.5 h-3.5 text-primary-600" />
                        )}
                      </div>
                      <span className="font-mono text-xs text-neutral-500 shrink-0">
                        {formatDate(entry.ngay_ct)}
                      </span>
                    </div>
                    {entry.dien_giai && (
                      <div className="text-xs text-neutral-700 mt-1 line-clamp-2">
                        {entry.dien_giai}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-neutral-100 text-xs font-mono">
                      <div>
                        {entry.ps_tang !== 0 && (
                          <span className="text-rose-700 font-bold">
                            +{formatSpaceNumber(entry.ps_tang)}
                          </span>
                        )}
                        {entry.ps_giam !== 0 && (
                          <span className="text-emerald-700 font-bold ml-1">
                            -{formatSpaceNumber(entry.ps_giam)}
                          </span>
                        )}
                      </div>
                      <div className="text-neutral-600">
                        LK:{" "}
                        <b className="text-primary-900">
                          {formatSpaceNumber(running)}
                        </b>
                      </div>
                    </div>
                  </div>
                );
              })}
              {hasMoreMobile && (
                <button
                  type="button"
                  onClick={() =>
                    setMobileLimit((prev) =>
                      Math.min(entries.length, prev + MOBILE_PAGE_SIZE),
                    )
                  }
                  className="w-full py-2 rounded-xl border border-primary-300 bg-white text-xs font-semibold text-primary-800 hover:bg-primary-50"
                >
                  Hiển thị thêm ({entries.length - mobileLimit} chứng từ còn lại)
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  const visibleRows = flatRows.slice(startIndex, endIndex);

  return (
    <div
      ref={gridScrollRef}
      className="flex-1 overflow-auto table-sticky-header bg-white"
      data-purpose="ledger-grid-container"
    >
      <table
        ref={tableRef}
        className="w-full text-left dense-table border-collapse text-[12.5px] xl-grid"
      >
        <thead
          ref={gridHeadRef}
          className="sticky top-0 z-10 bg-neutral-100 [&_th]:bg-neutral-100 text-neutral-600 font-semibold text-[11px] uppercase tracking-wider select-none border-b border-neutral-300"
        >
          <tr>
            <th
              className="w-9 text-center border-r border-neutral-200"
              scope="col"
            >
              #
            </th>
            <th
              className="w-14 text-center border-r border-neutral-200"
              scope="col"
            >
              Ctừ
            </th>
            <th
              className="w-24 text-center border-r border-neutral-200"
              scope="col"
            >
              Ngày
            </th>
            <th
              className="w-28 text-left border-r border-neutral-200 font-mono"
              scope="col"
            >
              Số phiếu
            </th>
            <th
              className="min-w-[260px] border-r border-neutral-200"
              scope="col"
            >
              Diễn giải
            </th>
            <th
              className="w-32 text-right pr-3 border-r border-neutral-200"
              scope="col"
            >
              Ps tăng
            </th>
            <th
              className="w-32 text-right pr-3 border-r border-neutral-200"
              scope="col"
            >
              Ps giảm
            </th>
            <th className="w-36 text-right pr-3" scope="col">
              Lũy kế
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 font-sans">
          {topSpacerHeight > 0 && (
            <tr aria-hidden="true">
              <td colSpan={8} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
            </tr>
          )}
          {visibleRows.map((row, offset) => {
            const vrowIndex = startIndex + offset;
            return (
              <LedgerGridRow
                key={row.key}
                row={row}
                vrowIndex={vrowIndex}
                isSelected={selectedRowKey === row.key}
                onSelectRowKey={onSelectRowKey}
                onOpenEntryVoucher={onOpenEntryVoucher}
                onCellKeyDown={handleBodyCellKeyDown}
                onCellCopy={handleCellCopy}
              />
            );
          })}
          {bottomSpacerHeight > 0 && (
            <tr aria-hidden="true">
              <td
                colSpan={8}
                style={{ height: bottomSpacerHeight, padding: 0, border: 0 }}
              />
            </tr>
          )}

          {loading ? (
            <tr>
              <td
                colSpan={8}
                className="px-4 py-10 text-center text-neutral-400"
              >
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1.5 text-primary-600" />
                Đang tải sổ chi tiết công nợ...
              </td>
            </tr>
          ) : !inputMaDt.trim() && !ledger ? (
            <tr>
              <td
                colSpan={8}
                className="px-4 py-10 text-center text-neutral-400 italic"
              >
                Nhập Mã ĐT rồi nhấn Enter để tra cứu sổ chi tiết công nợ.
              </td>
            </tr>
          ) : entries.length === 0 ? (
            <tr>
              <td
                colSpan={8}
                className="px-4 py-8 text-center text-neutral-400 italic"
              >
                Không có phát sinh trong khoảng thời gian đã chọn.
              </td>
            </tr>
          ) : null}
        </tbody>
        <tfoot className="sticky bottom-0 z-10 bg-white border-t-2 border-slate-300 shadow-[0_-1px_0_#cbd5e1]">
          <LedgerGridRow
            row={periodRow}
            isSelected={selectedRowKey === "period"}
            onSelectRowKey={onSelectRowKey}
            onOpenEntryVoucher={onOpenEntryVoucher}
            onCellKeyDown={handlePeriodKeyDown}
            onCellCopy={handleCellCopy}
          />
          <LedgerGridRow
            row={closingRow}
            isSelected={selectedRowKey === "closing"}
            onSelectRowKey={onSelectRowKey}
            onOpenEntryVoucher={onOpenEntryVoucher}
            onCellKeyDown={handleClosingKeyDown}
            onCellCopy={handleCellCopy}
          />
        </tfoot>
      </table>
    </div>
  );
};
