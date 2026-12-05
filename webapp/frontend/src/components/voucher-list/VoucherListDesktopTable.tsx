import React from "react";
import { RefreshCw } from "lucide-react";
import { VoucherHeader } from "../../types/voucher";
import { formatCurrency, formatDate } from "../../lib/format";
import { handleExcelMouseDown } from "../ui/excelCell";

interface VoucherListDesktopTableProps {
  vouchers: VoucherHeader[];
  loading: boolean;
  isWarehouse: boolean;
  selectedStt: string | null;
  flashStt?: string | null;
  markedStts?: Set<string>;
  allVisibleMarked: boolean;
  splitRatio: number;
  masterScrollRef: React.RefObject<HTMLDivElement>;
  masterHeadRef: React.RefObject<HTMLTableSectionElement>;
  rowRefs: React.MutableRefObject<Record<string, HTMLTableRowElement | null>>;
  userSelectedSttRef: React.MutableRefObject<string | null>;
  onSelectStt: (stt: string) => void;
  onEditVoucher?: (stt: string) => void;
  onToggleMark?: (stt: string) => void;
  onToggleSelectAll?: (selectAll: boolean) => void;
  ensureRowVisible: (stt: string | null, immediateClamp?: boolean) => void;
  handleMasterCellFocus: (
    colIdx: number,
    stt: string,
    input: HTMLInputElement,
  ) => void;
  handleMasterCellKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number,
  ) => void;
  handleMasterCellCopy: (e: React.ClipboardEvent<HTMLInputElement>) => void;
}

export const VoucherListDesktopTable: React.FC<VoucherListDesktopTableProps> = ({
  vouchers,
  loading,
  isWarehouse,
  selectedStt,
  flashStt,
  markedStts,
  allVisibleMarked,
  splitRatio,
  masterScrollRef,
  masterHeadRef,
  rowRefs,
  userSelectedSttRef,
  onSelectStt,
  onEditVoucher,
  onToggleMark,
  onToggleSelectAll,
  ensureRowVisible,
  handleMasterCellFocus,
  handleMasterCellKeyDown,
  handleMasterCellCopy,
}) => {
  return (
    <section
      style={{ flexBasis: `${Math.round(splitRatio * 1000) / 10}%` }}
      className="shrink-0 grow-0 flex flex-col min-h-[120px] bg-white border-b border-neutral-300 overflow-hidden"
    >
      <div
        ref={masterScrollRef}
        className="flex-1 overflow-auto table-sticky-header"
      >
        <table className="w-full text-left dense-table border-collapse text-[12.5px] xl-grid">
          <thead
            ref={masterHeadRef}
            className="sticky top-0 z-10 bg-neutral-100 [&_th]:bg-neutral-100 text-neutral-600 font-semibold text-[11px] uppercase tracking-wider select-none border-b border-neutral-300"
          >
            <tr>
              <th
                className="w-8 text-center border-r border-neutral-200"
                scope="col"
                title="Chọn / bỏ chọn tất cả (Ctrl+A / Ctrl+U)"
              >
                {onToggleSelectAll ? (
                  <input
                    type="checkbox"
                    checked={allVisibleMarked}
                    onChange={(e) => onToggleSelectAll(e.target.checked)}
                    aria-label="Chọn tất cả chứng từ trên trang"
                    className="w-3.5 h-3.5 accent-tertiary-600 cursor-pointer align-middle"
                  />
                ) : (
                  "✓"
                )}
              </th>
              <th className="w-14 text-center border-r border-neutral-200" scope="col">
                Ctừ
              </th>
              <th className="w-24 text-center border-r border-neutral-200" scope="col">
                Ngày
              </th>
              <th className="w-28 text-left border-r border-neutral-200 font-mono" scope="col">
                Số
              </th>
              <th className="min-w-[240px] border-r border-neutral-200" scope="col">
                Diễn giải
              </th>
              <th className="min-w-[200px] border-r border-neutral-200" scope="col">
                Đối tượng
              </th>
              <th
                className="w-20 text-center border-r border-neutral-200"
                scope="col"
                title="Người lập chứng từ"
              >
                Người lập
              </th>
              {!isWarehouse && (
                <th className="w-36 text-right pr-3" scope="col">
                  Tổng tiền
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 font-sans">
            {loading ? (
              <tr>
                <td
                  colSpan={isWarehouse ? 7 : 8}
                  className="px-4 py-12 text-center text-neutral-400"
                >
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-primary-600" />
                  Đang tải danh sách chứng từ...
                </td>
              </tr>
            ) : vouchers.length === 0 ? (
              <tr>
                <td
                  colSpan={isWarehouse ? 7 : 8}
                  className="px-4 py-12 text-center text-neutral-400 italic"
                >
                  Không tìm thấy chứng từ nào phù hợp bộ lọc.
                </td>
              </tr>
            ) : (
              vouchers.map((v, rowIdx) => {
                const isSelected = selectedStt === v.stt;
                const isMarked = markedStts?.has(v.stt) ?? false;
                const isFlashed = flashStt === v.stt;
                const isConfirmed = isWarehouse && Boolean(v.picked_up);
                return (
                  <tr
                    key={v.stt}
                    ref={(el) => {
                      if (el) rowRefs.current[v.stt] = el;
                      else delete rowRefs.current[v.stt];
                    }}
                    title={
                      isConfirmed
                        ? "Kế toán đã lấy phiếu kho này (Đã xác nhận)"
                        : undefined
                    }
                    onClick={() => {
                      if (selectedStt !== v.stt) {
                        userSelectedSttRef.current = v.stt;
                        onSelectStt(v.stt);
                      }
                      ensureRowVisible(v.stt, false);
                    }}
                    onDoubleClick={() => {
                      onEditVoucher?.(v.stt);
                    }}
                    className={[
                      isSelected
                        ? "xl-row-active"
                        : isMarked
                          ? "xl-row-marked"
                          : "",
                      isConfirmed ? "xl-row-confirmed" : "",
                      isFlashed
                        ? "ring-2 ring-inset ring-emerald-500/80 bg-emerald-50/70 transition-all duration-500"
                        : "transition-colors duration-300",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <td
                      className="xl-rowhead cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleMark?.(v.stt);
                      }}
                      title="Nhấn để đánh dấu (Space)"
                    >
                      <span
                        className={`inline-block w-3 h-3 rounded border align-middle ${
                          isMarked
                            ? "bg-tertiary-500 border-tertiary-600"
                            : "border-neutral-400 bg-white"
                        }`}
                      />
                    </td>
                    <td className="xl-cell">
                      <input
                        type="text"
                        readOnly
                        data-mode="select"
                        value={v.ma_ct || ""}
                        onMouseDown={(e) => handleExcelMouseDown(e, "select")}
                        onFocus={(e) =>
                          handleMasterCellFocus(1, v.stt, e.currentTarget)
                        }
                        onKeyDown={(e) =>
                          handleMasterCellKeyDown(e, rowIdx, 1)
                        }
                        onCopy={handleMasterCellCopy}
                        className="xl-input text-center font-mono font-medium text-neutral-600 grid-cell-input"
                      />
                    </td>
                    <td className="xl-cell">
                      <input
                        type="text"
                        readOnly
                        data-mode="select"
                        value={formatDate(v.ngay_ct)}
                        onMouseDown={(e) => handleExcelMouseDown(e, "select")}
                        onFocus={(e) =>
                          handleMasterCellFocus(2, v.stt, e.currentTarget)
                        }
                        onKeyDown={(e) =>
                          handleMasterCellKeyDown(e, rowIdx, 2)
                        }
                        onCopy={handleMasterCellCopy}
                        className="xl-input text-center font-mono text-neutral-700 grid-cell-input"
                      />
                    </td>
                    <td className="xl-cell">
                      <input
                        type="text"
                        readOnly
                        data-mode="select"
                        value={v.so_ct || v.stt}
                        onMouseDown={(e) => handleExcelMouseDown(e, "select")}
                        onFocus={(e) =>
                          handleMasterCellFocus(3, v.stt, e.currentTarget)
                        }
                        onKeyDown={(e) =>
                          handleMasterCellKeyDown(e, rowIdx, 3)
                        }
                        onCopy={handleMasterCellCopy}
                        className="xl-input font-mono font-semibold text-primary-700 grid-cell-input"
                      />
                    </td>
                    <td className="xl-cell min-w-[240px]">
                      <input
                        type="text"
                        readOnly
                        data-mode="select"
                        value={v.dien_giai0 || ""}
                        placeholder="—"
                        title={v.dien_giai0 || ""}
                        onMouseDown={(e) => handleExcelMouseDown(e, "select")}
                        onFocus={(e) =>
                          handleMasterCellFocus(4, v.stt, e.currentTarget)
                        }
                        onKeyDown={(e) =>
                          handleMasterCellKeyDown(e, rowIdx, 4)
                        }
                        onCopy={handleMasterCellCopy}
                        className="xl-input text-black truncate grid-cell-input"
                      />
                    </td>
                    <td className="xl-cell min-w-[200px]">
                      <input
                        type="text"
                        readOnly
                        data-mode="select"
                        value={v.ten_dt || v.ma_dt || ""}
                        placeholder="—"
                        title={v.ten_dt || v.ma_dt || ""}
                        onMouseDown={(e) => handleExcelMouseDown(e, "select")}
                        onFocus={(e) =>
                          handleMasterCellFocus(5, v.stt, e.currentTarget)
                        }
                        onKeyDown={(e) =>
                          handleMasterCellKeyDown(e, rowIdx, 5)
                        }
                        onCopy={handleMasterCellCopy}
                        className="xl-input text-black truncate grid-cell-input"
                      />
                    </td>
                    <td className="xl-cell">
                      <input
                        type="text"
                        readOnly
                        data-mode="select"
                        value={v.user_name || ""}
                        placeholder="—"
                        title={v.user_name || ""}
                        onMouseDown={(e) => handleExcelMouseDown(e, "select")}
                        onFocus={(e) =>
                          handleMasterCellFocus(6, v.stt, e.currentTarget)
                        }
                        onKeyDown={(e) =>
                          handleMasterCellKeyDown(e, rowIdx, 6)
                        }
                        onCopy={handleMasterCellCopy}
                        className="xl-input text-center font-mono text-[11px] text-neutral-600 grid-cell-input"
                      />
                    </td>
                    {!isWarehouse && (
                      <td className="xl-cell">
                        <input
                          type="text"
                          readOnly
                          data-mode="select"
                          value={formatCurrency(v.ttien_nt0, v.ma_tte)}
                          onMouseDown={(e) =>
                            handleExcelMouseDown(e, "select")
                          }
                          onFocus={(e) =>
                            handleMasterCellFocus(7, v.stt, e.currentTarget)
                          }
                          onKeyDown={(e) =>
                            handleMasterCellKeyDown(e, rowIdx, 7)
                          }
                          onCopy={handleMasterCellCopy}
                          className="xl-input text-right font-mono font-medium text-neutral-900 pr-3 grid-cell-input"
                        />
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        {!loading && vouchers.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none select-none"
            style={{ height: "calc((100% - 26px) / 3)", minHeight: "48px" }}
          />
        )}
      </div>
    </section>
  );
};
