import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Package, RefreshCw } from "lucide-react";
import {
  DebtReconciliationData,
  DebtReconciliationEntry,
} from "../../types/debt";
import { formatDate, formatNumber2 } from "../../lib/format";
import { arrowDir, handleExcelMouseDown, selectAllLater } from "../ui/excelCell";
import { useVirtualExcelGrid } from "../ui/useVirtualExcelGrid";
import { useIsMobile } from "../../hooks/useViewport";
import {
  DEBT_SUMMARY_CARD_CLASSES,
  DEBT_SUMMARY_ROW_CLASSES,
  formatSpaceNumber,
} from "./debtUtils";

interface ReconGridRowData {
  key: string;
  rowHead: string;
  maCt: string;
  ngay: string;
  soCt: string;
  dienGiai: string;
  soLuong: string;
  donGia: string;
  thanhTien: string;
  psNo: string;
  psCo: string;
  entry?: DebtReconciliationEntry;
  isItem?: boolean;
  isSummary?: boolean;
  rowClassName?: string;
  maCtClassName?: string;
  ngayClassName?: string;
  soCtClassName?: string;
  dienGiaiClassName?: string;
  soLuongClassName?: string;
  donGiaClassName?: string;
  thanhTienClassName?: string;
  psNoClassName?: string;
  psCoClassName?: string;
}

export interface DebtReconciliationTableProps {
  data: DebtReconciliationData | null;
  entries: DebtReconciliationEntry[];
  loading: boolean;
  inputMaDt: string;
  showItems?: boolean;
  selectedRowKey: string | null;
  gridScrollRef: React.MutableRefObject<HTMLDivElement | null>;
  gridHeadRef: React.MutableRefObject<HTMLTableSectionElement | null>;
  tableRef: React.MutableRefObject<HTMLTableElement | null>;
  onSelectRowKey: (key: string) => void;
  onOpenEntryVoucher: (entry: DebtReconciliationEntry) => void;
}

const MOBILE_PAGE_SIZE = 60;

interface ReconGridRowProps {
  row: ReconGridRowData;
  isSelected: boolean;
  vrowIndex?: number;
  onSelectRowKey: (key: string) => void;
  onOpenEntryVoucher: (entry: DebtReconciliationEntry) => void;
  onCellKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    vrowIndex: number,
  ) => void;
  onCellCopy: (e: React.ClipboardEvent<HTMLInputElement>) => void;
}

const ReconGridRow = React.memo<ReconGridRowProps>(
  ({
    row,
    isSelected,
    vrowIndex,
    onSelectRowKey,
    onOpenEntryVoucher,
    onCellKeyDown,
    onCellCopy,
  }) => {
    const rowStateClass = isSelected ? "xl-row-active" : row.rowClassName || "";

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
        className={rowStateClass}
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
            className={`xl-input text-center font-mono grid-cell-input ${
              row.ngayClassName || "text-neutral-700"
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
            value={row.soCt}
            className={`xl-input text-center font-mono grid-cell-input ${
              row.soCtClassName || "font-semibold text-primary-800"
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
            className={`xl-input truncate grid-cell-input ${
              row.dienGiaiClassName || "text-neutral-800"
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
            value={row.soLuong}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.soLuongClassName || "text-neutral-800"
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
            value={row.donGia}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.donGiaClassName || "text-neutral-800"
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
            value={row.thanhTien}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.thanhTienClassName || "font-medium text-neutral-900"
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
            value={row.psNo}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.psNoClassName || "font-medium text-primary-900"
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
            value={row.psCo}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.psCoClassName || "font-medium text-emerald-700"
            }`}
          />
        </td>
      </tr>
    );
  },
);

ReconGridRow.displayName = "ReconGridRow";

export const DebtReconciliationTable: React.FC<
  DebtReconciliationTableProps
> = ({
  data,
  entries,
  loading,
  inputMaDt,
  showItems = true,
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

  const openingRow: ReconGridRowData = useMemo(
    () => ({
      key: "opening",
      rowHead: "—",
      maCt: "",
      ngay: "",
      soCt: "",
      dienGiai: "Dư đầu kỳ",
      soLuong: "",
      donGia: "",
      thanhTien: "",
      psNo:
        data && data.du_dau_tang > 0
          ? formatSpaceNumber(data.du_dau_tang)
          : "",
      psCo:
        data && data.du_dau_giam > 0
          ? formatSpaceNumber(data.du_dau_giam)
          : "",
      isSummary: true,
      rowClassName: DEBT_SUMMARY_ROW_CLASSES.opening,
      ngayClassName: "text-slate-400",
      dienGiaiClassName: "font-bold text-primary-950",
      psNoClassName: "font-bold text-primary-950",
      psCoClassName:
        data && data.du_dau_giam > 0
          ? "font-bold text-emerald-700"
          : "font-bold text-slate-700",
    }),
    [data],
  );

  const periodRow: ReconGridRowData = useMemo(
    () => ({
      key: "period",
      rowHead: "Σ",
      maCt: "",
      ngay: "",
      soCt: "",
      dienGiai: "Phát sinh trong kỳ",
      soLuong: "",
      donGia: "",
      thanhTien: "",
      psNo: data ? formatSpaceNumber(data.tong_ps_tang) : "0",
      psCo: data ? formatSpaceNumber(data.tong_ps_giam) : "0",
      isSummary: true,
      rowClassName: DEBT_SUMMARY_ROW_CLASSES.period,
      ngayClassName: "text-slate-400",
      dienGiaiClassName: "font-bold text-amber-950",
      psNoClassName: "font-bold text-amber-950",
      psCoClassName:
        data && data.tong_ps_giam !== 0
          ? "font-bold text-emerald-700"
          : "font-bold text-slate-700",
    }),
    [data],
  );

  const closingRow: ReconGridRowData = useMemo(
    () => ({
      key: "closing",
      rowHead: "≡",
      maCt: "",
      ngay: "",
      soCt: "",
      dienGiai: "Dư cuối kỳ",
      soLuong: "",
      donGia: "",
      thanhTien: "",
      psNo: data ? formatSpaceNumber(data.du_cuoi_tang) : "0",
      psCo: data ? formatSpaceNumber(data.du_cuoi_giam) : "0",
      isSummary: true,
      rowClassName: DEBT_SUMMARY_ROW_CLASSES.closing,
      ngayClassName: "text-slate-500",
      dienGiaiClassName: "font-bold uppercase text-primary-950",
      psNoClassName:
        data && data.du_cuoi_tang > 0
          ? "font-bold text-primary-950"
          : "font-bold text-slate-600",
      psCoClassName:
        data && data.du_cuoi_giam > 0
          ? "font-bold text-emerald-800"
          : "font-bold text-slate-600",
    }),
    [data],
  );

  const hasDetailList =
    !loading && (inputMaDt.trim() !== "" || data !== null) && entries.length > 0;

  const flatRows = useMemo<ReconGridRowData[]>(() => {
    const rows: ReconGridRowData[] = [openingRow];
    if (!hasDetailList) return rows;

    let visualRowCounter = 0;
    for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
      const entry = entries[entryIdx];
      const maCtUpper = (entry.ma_ct || "").trim().toUpperCase();
      const isDrillable = Boolean(
        entry.stt && (maCtUpper === "X1" || maCtUpper === "N5"),
      );
      const isCreditRow = entry.ps_giam > 0 && entry.ps_tang === 0;
      visualRowCounter += 1;

      rows.push({
        key: `entry-${entryIdx}`,
        rowHead: String(visualRowCounter),
        maCt: isDrillable ? `${maCtUpper} ↗` : entry.ma_ct || "",
        ngay: formatDate(entry.ngay_ct),
        soCt: entry.so_ct || "",
        dienGiai: entry.dien_giai || "",
        soLuong: "",
        donGia: "",
        thanhTien: "",
        psNo: entry.ps_tang !== 0 ? formatSpaceNumber(entry.ps_tang) : "",
        psCo: entry.ps_giam !== 0 ? formatSpaceNumber(entry.ps_giam) : "",
        entry,
        rowClassName: isCreditRow
          ? "[&>td.xl-cell]:!bg-emerald-50/45 [&>td.xl-rowhead]:!bg-emerald-100/50"
          : "[&>td.xl-cell]:!bg-slate-100/75 [&>td.xl-rowhead]:!bg-slate-200/70",
        maCtClassName: isDrillable
          ? "font-bold text-primary-800"
          : isCreditRow
            ? "font-bold text-amber-700"
            : "font-semibold text-neutral-700",
        ngayClassName: "font-semibold text-primary-900",
        soCtClassName: isDrillable
          ? "font-bold text-primary-800 cursor-pointer"
          : isCreditRow
            ? "font-semibold text-emerald-700"
            : "font-semibold text-primary-900",
        dienGiaiClassName: "font-semibold text-primary-900",
        psNoClassName: "font-semibold text-primary-900",
        psCoClassName: "font-semibold text-emerald-700",
      });

      if (showItems) {
        const items = entry.items || [];
        for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
          const item = items[itemIdx];
          visualRowCounter += 1;
          const ckTag =
            item.chiet_khau > 0 ? ` (CK ${Math.round(item.chiet_khau)}%)` : "";
          rows.push({
            key: `item-${entryIdx}-${itemIdx}`,
            rowHead: String(visualRowCounter),
            maCt: "",
            ngay: "",
            soCt: "",
            dienGiai: `${item.ten_vt || item.ma_vt}${ckTag}`,
            soLuong: formatNumber2(item.so_luong),
            donGia: formatSpaceNumber(item.don_gia),
            thanhTien: formatSpaceNumber(item.thanh_tien),
            psNo: "",
            psCo: "",
            entry,
            isItem: true,
            rowClassName: "bg-white",
            ngayClassName: "text-slate-400",
            dienGiaiClassName: "pl-6 text-slate-700",
            soLuongClassName: "text-slate-700",
            donGiaClassName: "text-slate-700",
            thanhTienClassName: "font-medium text-slate-900",
          });
        }
      }
    }

    return rows;
  }, [entries, hasDetailList, openingRow, showItems]);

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
    const visibleEntries = entries.slice(0, mobileLimit);
    const hasMoreMobile = entries.length > mobileLimit;
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-slate-50 overflow-hidden">
        {data && (
          <div className="p-2.5 grid grid-cols-2 gap-2 bg-white border-b border-neutral-200 shrink-0 text-xs">
            <div className={DEBT_SUMMARY_CARD_CLASSES.opening.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.opening.label}>
                Dư đầu kỳ
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.opening.value}>
                {formatSpaceNumber(data.du_dau)} ₫
              </div>
            </div>
            <div className={DEBT_SUMMARY_CARD_CLASSES.closing.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.closing.label}>
                Dư cuối kỳ
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.closing.value}>
                {formatSpaceNumber(data.du_cuoi)} ₫
              </div>
            </div>
            <div className={DEBT_SUMMARY_CARD_CLASSES.periodDebit.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodDebit.label}>
                PS Nợ (Trong kỳ)
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodDebit.value}>
                +{formatSpaceNumber(data.tong_ps_tang)}
              </div>
            </div>
            <div className={DEBT_SUMMARY_CARD_CLASSES.periodCredit.box}>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodCredit.label}>
                PS Có (Trong kỳ)
              </div>
              <div className={DEBT_SUMMARY_CARD_CLASSES.periodCredit.value}>
                -{formatSpaceNumber(data.tong_ps_giam)}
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
              Đang tải đối chiếu công nợ chi tiết...
            </div>
          ) : !inputMaDt.trim() && !data ? (
            <div className="py-12 text-center text-neutral-400 italic text-xs">
              Nhập Mã ĐT rồi bấm Tìm kiếm để xem đối chiếu chi tiết hàng hóa.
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
                const isCreditRow = entry.ps_giam > 0 && entry.ps_tang === 0;
                const items = showItems ? entry.items || [] : [];
                return (
                  <div
                    key={rowKey}
                    className={`rounded-xl border shadow-sm overflow-hidden bg-white ${
                      selectedRowKey === rowKey ||
                      selectedRowKey?.startsWith(`item-${idx}-`)
                        ? "border-primary-500 ring-1 ring-primary-300"
                        : isCreditRow
                          ? "border-emerald-200"
                          : "border-neutral-200"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectRowKey(rowKey);
                        if (isDrillable) onOpenEntryVoucher(entry);
                      }}
                      className={`w-full text-left p-2.5 flex flex-col gap-1 cursor-pointer ${
                        isCreditRow ? "bg-emerald-50/40" : "bg-slate-50/90"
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
                          <span className="font-mono font-bold text-xs text-primary-900">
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
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-neutral-700 truncate">
                          {entry.dien_giai || "—"}
                        </span>
                        <span className="font-mono font-bold shrink-0">
                          {entry.ps_tang !== 0 && (
                            <span className="text-primary-900">
                              +{formatSpaceNumber(entry.ps_tang)}
                            </span>
                          )}
                          {entry.ps_giam !== 0 && (
                            <span className="text-emerald-700 ml-1">
                              -{formatSpaceNumber(entry.ps_giam)}
                            </span>
                          )}
                        </span>
                      </div>
                    </button>

                    {items.length > 0 && (
                      <div className="divide-y divide-neutral-100 border-t border-neutral-200 bg-white">
                        {items.map((it, itemIdx) => (
                          <div
                            key={it.stt0 || `${idx}-${itemIdx}`}
                            onClick={() => onSelectRowKey(`item-${idx}-${itemIdx}`)}
                            className="px-3 py-1.5 text-xs flex flex-col gap-0.5"
                          >
                            <div className="font-medium text-neutral-800 flex items-start gap-1.5">
                              <Package className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
                              <span>
                                {it.ten_vt || it.ma_vt}
                                {it.chiet_khau > 0 && (
                                  <span className="ml-1 text-[10px] font-mono text-amber-700">
                                    (CK {Math.round(it.chiet_khau)}%)
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="flex items-center justify-between pl-5 font-mono text-[11px] text-neutral-600">
                              <span>
                                {formatNumber2(it.so_luong)} ×{" "}
                                {formatSpaceNumber(it.don_gia)}
                              </span>
                              <span className="font-semibold text-neutral-900">
                                {formatSpaceNumber(it.thanh_tien)}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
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
      data-purpose="reconciliation-grid-container"
    >
      <table
        ref={tableRef}
        className="w-full text-left dense-table border-collapse text-[12.5px] xl-grid"
      >
        <thead
          ref={gridHeadRef}
          className="sticky top-0 z-10 bg-slate-100 [&_th]:bg-slate-100 text-primary-900 font-bold text-[11px] uppercase tracking-tight select-none border-b-2 border-slate-300"
        >
          <tr>
            <th className="w-9 text-center border-r border-slate-200" scope="col">
              #
            </th>
            <th className="w-14 text-center border-r border-slate-200" scope="col">
              Mã
            </th>
            <th className="w-24 text-center border-r border-slate-200" scope="col">
              Ngày
            </th>
            <th className="w-24 text-center border-r border-slate-200" scope="col">
              Số
            </th>
            <th className="min-w-[260px] border-r border-slate-200" scope="col">
              Diễn giải
            </th>
            <th className="w-24 text-right pr-2.5 border-r border-slate-200" scope="col">
              Số lượng
            </th>
            <th className="w-28 text-right pr-2.5 border-r border-slate-200" scope="col">
              Đơn giá
            </th>
            <th className="w-32 text-right pr-2.5 border-r border-slate-200" scope="col">
              Thành tiền
            </th>
            <th className="w-32 text-right pr-2.5 border-r border-slate-200" scope="col">
              Ps nợ
            </th>
            <th className="w-28 text-right pr-2.5" scope="col">
              Ps có
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 font-sans">
          {topSpacerHeight > 0 && (
            <tr aria-hidden="true">
              <td colSpan={10} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
            </tr>
          )}
          {visibleRows.map((row, offset) => {
            const vrowIndex = startIndex + offset;
            return (
              <ReconGridRow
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
                colSpan={10}
                style={{ height: bottomSpacerHeight, padding: 0, border: 0 }}
              />
            </tr>
          )}

          {loading ? (
            <tr>
              <td
                colSpan={10}
                className="px-4 py-10 text-center text-neutral-400"
              >
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-1.5 text-primary-600" />
                Đang tải đối chiếu công nợ chi tiết...
              </td>
            </tr>
          ) : !inputMaDt.trim() && !data ? (
            <tr>
              <td
                colSpan={10}
                className="px-4 py-10 text-center text-neutral-400 italic"
              >
                Nhập Mã ĐT rồi nhấn Enter để tra cứu đối chiếu công nợ chi tiết.
              </td>
            </tr>
          ) : entries.length === 0 ? (
            <tr>
              <td
                colSpan={10}
                className="px-4 py-8 text-center text-neutral-400 italic"
              >
                Không có phát sinh trong khoảng thời gian đã chọn.
              </td>
            </tr>
          ) : null}
        </tbody>
        <tfoot className="sticky bottom-0 z-10 bg-white border-t-2 border-slate-300 shadow-[0_-1px_0_#cbd5e1]">
          <ReconGridRow
            row={periodRow}
            isSelected={selectedRowKey === "period"}
            onSelectRowKey={onSelectRowKey}
            onOpenEntryVoucher={onOpenEntryVoucher}
            onCellKeyDown={handlePeriodKeyDown}
            onCellCopy={handleCellCopy}
          />
          <ReconGridRow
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
