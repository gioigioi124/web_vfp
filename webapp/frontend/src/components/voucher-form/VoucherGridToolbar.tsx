import React from "react";
import { CopyPlus, Redo2, Table, Undo2 } from "lucide-react";
import { VoucherDetail } from "../../types/voucher";
import { formatCompactNumber } from "../../lib/format";
import { PromotionCounter } from "../PromotionCounter";

interface VoucherGridToolbarProps {
  items: VoucherDetail[];
  activeRowIndex: number;
  ngayCt: string;
  maTte: string;
  isWarehouse: boolean;
  isEditable: boolean;
  voucherKey: string;
  historyCounts: { undo: number; redo: number };
  highlightSpecs: boolean;
  totalQty: number;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicateRow: (idx: number) => void;
  onToggleHighlightSpecs: () => void;
}

export const VoucherGridToolbar: React.FC<VoucherGridToolbarProps> = ({
  items,
  activeRowIndex,
  ngayCt,
  maTte,
  isWarehouse,
  isEditable,
  voucherKey,
  historyCounts,
  highlightSpecs,
  totalQty,
  onUndo,
  onRedo,
  onDuplicateRow,
  onToggleHighlightSpecs,
}) => {
  return (
    <div
      className="bg-neutral-100 px-3 py-1.5 md:py-1 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 shrink-0"
      data-purpose="grid-actions"
    >
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        <span className="font-bold text-xs uppercase tracking-wide text-neutral-700 flex items-center gap-1 shrink-0">
          <Table className="w-3.5 h-3.5 text-primary-600" /> Chi tiết hàng hóa
        </span>
        <span className="text-neutral-400">|</span>
        <span className="text-neutral-500 text-[11px] whitespace-nowrap">
          <b className="text-neutral-800">{items.length} dòng</b>
        </span>
        <span className="hidden sm:inline text-neutral-400">|</span>
        <div className="hidden sm:block">
          <PromotionCounter
            items={items}
            ngayCt={ngayCt}
            maTte={maTte}
            isWarehouse={isWarehouse}
            voucherKey={voucherKey}
          />
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {isEditable && (
          <div className="inline-flex items-center bg-white border border-neutral-300 rounded shadow-sm overflow-hidden">
            <button
              type="button"
              onClick={onUndo}
              disabled={historyCounts.undo === 0}
              title={`Hoàn tác bước trước (Ctrl+Z)${historyCounts.undo > 0 ? ` — còn ${historyCounts.undo} bước` : ""}`}
              className="px-2 md:px-1.5 py-1 md:py-0.5 text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-r border-neutral-200 transition-colors"
              aria-label="Hoàn tác"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={historyCounts.redo === 0}
              title={`Làm lại (Ctrl+Y)${historyCounts.redo > 0 ? ` — còn ${historyCounts.redo} bước` : ""}`}
              className="px-2 md:px-1.5 py-1 md:py-0.5 text-neutral-700 hover:bg-neutral-100 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-r border-neutral-200 transition-colors"
              aria-label="Làm lại"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDuplicateRow(activeRowIndex)}
              disabled={!items[activeRowIndex]?.ma_vt?.trim()}
              title="Nhân đôi dòng đang chọn (Ctrl+Shift+D)"
              className="inline-flex items-center gap-1 px-2 py-1 md:py-0.5 text-[11px] font-medium text-neutral-700 hover:bg-primary-50 hover:text-primary-800 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span>Nhân đôi</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleHighlightSpecs}
          aria-pressed={highlightSpecs}
          title="Bật/tắt tô màu phân loại và tô đậm kích thước trong Tên vật tư"
          className={`hidden md:inline-block px-2 py-0.5 rounded border shadow-sm text-[11px] transition-colors cursor-pointer ${
            highlightSpecs
              ? "bg-primary-50 border-primary-300 text-primary-800 font-semibold hover:bg-primary-100"
              : "bg-white border-neutral-300 text-neutral-500 font-medium hover:bg-neutral-50"
          }`}
        >
          Phân loại
        </button>
        <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-neutral-300 shadow-sm text-xs">
          <span className="text-[11px] text-neutral-500 font-medium">
            Tổng SL:
          </span>
          <span className="font-mono font-bold text-neutral-800">
            {formatCompactNumber(totalQty)}
          </span>
        </div>
      </div>
    </div>
  );
};
