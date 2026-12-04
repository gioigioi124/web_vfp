import React from "react";
import { ChevronRight, Package, RefreshCw } from "lucide-react";
import {
  DebtReconciliationData,
  DebtReconciliationEntry,
} from "../../types/debt";
import { formatDate, formatNumber2 } from "../../lib/format";
import { handleExcelMouseDown, selectAllLater } from "../ui/excelCell";
import { useIsMobile } from "../../hooks/useViewport";
import { formatSpaceNumber } from "./debtUtils";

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
  selectedRowKey: string | null;
  gridScrollRef: React.MutableRefObject<HTMLDivElement | null>;
  gridHeadRef: React.MutableRefObject<HTMLTableSectionElement | null>;
  tableRef: React.MutableRefObject<HTMLTableElement | null>;
  onSelectRowKey: (key: string) => void;
  onOpenEntryVoucher: (entry: DebtReconciliationEntry) => void;
  onCellKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    colIdx: number,
    entry?: DebtReconciliationEntry,
  ) => void;
  onCellCopy: (e: React.ClipboardEvent<HTMLInputElement>) => void;
}

export const DebtReconciliationTable: React.FC<
  DebtReconciliationTableProps
> = ({
  data,
  entries,
  loading,
  inputMaDt,
  selectedRowKey,
  gridScrollRef,
  gridHeadRef,
  tableRef,
  onSelectRowKey,
  onOpenEntryVoucher,
  onCellKeyDown,
  onCellCopy,
}) => {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-slate-50 overflow-hidden">
        {data && (
          <div className="p-2.5 grid grid-cols-2 gap-2 bg-white border-b border-neutral-200 shrink-0 text-xs">
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-2.5 py-1.5">
              <div className="text-[10px] font-bold uppercase text-primary-800">
                Dư đầu kỳ
              </div>
              <div className="font-mono font-bold text-primary-900">
                {formatSpaceNumber(data.du_dau)} ₫
              </div>
            </div>
            <div className="rounded-lg border border-primary-800 bg-primary-900 px-2.5 py-1.5 text-white">
              <div className="text-[10px] font-bold uppercase text-primary-200">
                Dư cuối kỳ
              </div>
              <div className="font-mono font-bold text-white">
                {formatSpaceNumber(data.du_cuoi)} ₫
              </div>
            </div>
            <div className="rounded-lg border border-rose-200 bg-rose-50/50 px-2.5 py-1">
              <div className="text-[10px] font-bold uppercase text-rose-700">
                PS Nợ (Trong kỳ)
              </div>
              <div className="font-mono font-bold text-rose-800">
                +{formatSpaceNumber(data.tong_ps_tang)}
              </div>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1">
              <div className="text-[10px] font-bold uppercase text-emerald-700">
                PS Có (Trong kỳ)
              </div>
              <div className="font-mono font-bold text-emerald-800">
                -{formatSpaceNumber(data.tong_ps_giam)}
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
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
            entries.map((entry, idx) => {
              const rowKey = `entry-${idx}`;
              const maCtUpper = (entry.ma_ct || "").trim().toUpperCase();
              const isDrillable = Boolean(
                entry.stt && (maCtUpper === "X1" || maCtUpper === "N5"),
              );
              const isCreditRow = entry.ps_giam > 0 && entry.ps_tang === 0;
              const items = entry.items || [];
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
            })
          )}
        </div>
      </div>
    );
  }

  const renderGridRow = (row: ReconGridRowData) => {
    const isSelected = selectedRowKey === row.key;
    const cellFocusProps = (colIdx: number) => ({
      type: "text" as const,
      readOnly: true,
      "data-mode": "select" as const,
      onMouseDown: (e: React.MouseEvent<HTMLInputElement>) =>
        handleExcelMouseDown(e, "select"),
      onFocus: (e: React.FocusEvent<HTMLInputElement>) => {
        onSelectRowKey(row.key);
        e.currentTarget.select();
        selectAllLater(e.currentTarget);
      },
      onDoubleClick: () => {
        if (row.entry) onOpenEntryVoucher(row.entry);
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) =>
        onCellKeyDown(e, colIdx, row.entry),
      onCopy: onCellCopy,
    });

    const rowStateClass = isSelected
      ? "xl-row-active"
      : row.rowClassName || "";

    return (
      <tr
        key={row.key}
        data-grid-row="true"
        data-row-key={row.key}
        onClick={() => onSelectRowKey(row.key)}
        onDoubleClick={() => {
          if (row.entry) onOpenEntryVoucher(row.entry);
        }}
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
            {...cellFocusProps(1)}
            value={row.maCt}
            className={`xl-input text-center font-mono grid-cell-input ${
              row.maCtClassName || "font-medium text-neutral-600"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(2)}
            value={row.ngay}
            className={`xl-input text-center font-mono grid-cell-input ${
              row.ngayClassName || "text-neutral-700"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(3)}
            value={row.soCt}
            className={`xl-input text-center font-mono grid-cell-input ${
              row.soCtClassName || "font-semibold text-primary-800"
            }`}
          />
        </td>
        <td className="xl-cell min-w-[260px]">
          <input
            {...cellFocusProps(4)}
            value={row.dienGiai}
            title={row.dienGiai}
            className={`xl-input truncate grid-cell-input ${
              row.dienGiaiClassName || "text-neutral-800"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(5)}
            value={row.soLuong}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.soLuongClassName || "text-neutral-800"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(6)}
            value={row.donGia}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.donGiaClassName || "text-neutral-800"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(7)}
            value={row.thanhTien}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.thanhTienClassName || "font-medium text-neutral-900"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(8)}
            value={row.psNo}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.psNoClassName || "font-medium text-primary-900"
            }`}
          />
        </td>
        <td className="xl-cell">
          <input
            {...cellFocusProps(9)}
            value={row.psCo}
            className={`xl-input text-right font-mono pr-2.5 grid-cell-input ${
              row.psCoClassName || "font-medium text-emerald-700"
            }`}
          />
        </td>
      </tr>
    );
  };

  let visualRowCounter = 0;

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
          {/* Dư đầu kỳ */}
          {renderGridRow({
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
            rowClassName: "[&>td.xl-cell]:!bg-blue-50 [&>td.xl-rowhead]:!bg-blue-100/70",
            ngayClassName: "text-slate-400",
            dienGiaiClassName: "font-bold text-primary-900",
            psNoClassName: "font-bold text-primary-900",
            psCoClassName: "font-bold text-emerald-700",
          })}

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
          ) : (
            entries.flatMap((entry, entryIdx) => {
              const maCtUpper = (entry.ma_ct || "").trim().toUpperCase();
              const isDrillable = Boolean(
                entry.stt && (maCtUpper === "X1" || maCtUpper === "N5"),
              );
              const isCreditRow = entry.ps_giam > 0 && entry.ps_tang === 0;
              visualRowCounter += 1;
              const headerRow = renderGridRow({
                key: `entry-${entryIdx}`,
                rowHead: String(visualRowCounter),
                maCt: isDrillable ? `${maCtUpper} ↗` : entry.ma_ct || "",
                ngay: formatDate(entry.ngay_ct),
                soCt: entry.so_ct || "",
                dienGiai: entry.dien_giai || "",
                soLuong: "",
                donGia: "",
                thanhTien: "",
                psNo:
                  entry.ps_tang !== 0 ? formatSpaceNumber(entry.ps_tang) : "",
                psCo:
                  entry.ps_giam !== 0 ? formatSpaceNumber(entry.ps_giam) : "",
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

              const itemRows = (entry.items || []).map((item, itemIdx) => {
                visualRowCounter += 1;
                const ckTag =
                  item.chiet_khau > 0
                    ? ` (CK ${Math.round(item.chiet_khau)}%)`
                    : "";
                return renderGridRow({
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
              });

              return [headerRow, ...itemRows];
            })
          )}
        </tbody>
        <tfoot className="sticky bottom-0 z-10 bg-white border-t-2 border-slate-300 shadow-[0_-1px_0_#cbd5e1]">
          {renderGridRow({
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
            rowClassName: "[&>td.xl-cell]:!bg-slate-100 [&>td.xl-rowhead]:!bg-slate-200/80",
            ngayClassName: "text-slate-400",
            dienGiaiClassName: "font-bold text-primary-900",
            psNoClassName: "font-bold text-primary-900",
            psCoClassName: "font-bold text-emerald-700",
          })}

          {renderGridRow({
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
            rowClassName:
              selectedRowKey === "closing"
                ? "xl-row-active"
                : "[&>td.xl-cell]:!bg-primary-900 [&>td]:!border-primary-800 [&>td.xl-rowhead]:!bg-primary-950 [&>td.xl-rowhead]:!text-blue-200",
            ngayClassName:
              selectedRowKey === "closing" ? "text-slate-500" : "text-blue-200",
            dienGiaiClassName:
              selectedRowKey === "closing"
                ? "font-bold uppercase text-primary-950"
                : "font-bold uppercase text-white",
            psNoClassName:
              selectedRowKey === "closing"
                ? "font-bold text-primary-950"
                : "font-bold text-white",
            psCoClassName:
              selectedRowKey === "closing"
                ? "font-bold text-emerald-800"
                : "font-bold text-emerald-200",
          })}
        </tfoot>
      </table>
    </div>
  );
};
