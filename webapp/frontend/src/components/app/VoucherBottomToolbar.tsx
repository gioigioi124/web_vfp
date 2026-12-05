import React from "react";
import { Filter, Keyboard } from "lucide-react";

interface VoucherBottomToolbarProps {
  printPrice: "1" | "0";
  setPrintPrice: React.Dispatch<React.SetStateAction<"1" | "0">>;
  markedCount: number;
  selectedStt: string | null;
  onAction: (actionId: string) => void;
  onOpenShortcuts: () => void;
}

export const VoucherBottomToolbar: React.FC<VoucherBottomToolbarProps> = ({
  printPrice,
  setPrintPrice,
  markedCount,
  selectedStt,
  onAction,
  onOpenShortcuts,
}) => {
  return (
    <footer className="bg-neutral-900 text-neutral-200 border-t border-neutral-800 px-3 py-1.5 md:py-1 pb-safe flex-shrink-0 z-20 text-[11px]">
      {/* Mobile Compact Action Bar (< md) */}
      <div className="flex md:hidden items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => onAction("NEW")}
            className="h-10 px-3.5 rounded-lg bg-primary-700 hover:bg-primary-800 active:bg-primary-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow cursor-pointer shrink-0"
          >
            <span>+ Thêm</span>
          </button>
          <button
            type="button"
            onClick={() => onAction("FILTER")}
            className="h-10 px-3 rounded-lg bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Lọc</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPrintPrice((p) => (p === "1" ? "0" : "1"))}
            className={`h-10 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
              printPrice === "1"
                ? "bg-neutral-800 border-primary-500 text-primary-200"
                : "bg-neutral-800 border-neutral-700 text-neutral-400"
            }`}
            title="Chuyển đổi in giá bán / không in giá"
          >
            {printPrice === "1" ? "Có giá" : "0 giá"}
          </button>
          <button
            type="button"
            onClick={() => onAction(markedCount > 0 ? "PRINT" : "PREVIEW")}
            disabled={!selectedStt && markedCount === 0}
            className="h-10 px-3 rounded-lg bg-neutral-800 hover:bg-primary-700 disabled:opacity-40 border border-neutral-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{markedCount > 0 ? `In (${markedCount})` : "In phiếu"}</span>
          </button>
        </div>
      </div>

      {/* Desktop Action Toolbar (>= md) */}
      <div className="hidden md:flex items-center justify-between flex-wrap gap-y-1 gap-x-2">
        {/* Tùy chọn in */}
        <div className="flex items-center gap-2.5 bg-neutral-800/80 px-2 py-0.5 rounded border border-neutral-700 text-[11px]">
          <span className="font-medium text-neutral-300">Tùy chọn in:</span>
          <label className="inline-flex items-center gap-1 cursor-pointer font-medium text-white">
            <input
              checked={printPrice === "1"}
              onChange={() => setPrintPrice("1")}
              className="h-2.5 w-2.5 accent-primary-600"
              name="print_price"
              type="radio"
              value="1"
            />
            <span>
              <span className="font-mono font-bold text-primary-300">1</span> - In giá bán
            </span>
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer text-neutral-300 hover:text-white">
            <input
              checked={printPrice === "0"}
              onChange={() => setPrintPrice("0")}
              className="h-2.5 w-2.5 accent-primary-600"
              name="print_price"
              type="radio"
              value="0"
            />
            <span>
              <span className="font-mono text-neutral-400">0</span> - Không in giá
            </span>
          </label>
        </div>

        {/* Nhóm phím thêm/sửa/xóa/in/lọc */}
        <div className="flex items-center flex-wrap gap-1 text-[11px]">
          <button
            onClick={() => onAction("NEW")}
            className="px-2 py-0.5 bg-neutral-800 hover:bg-primary-700 text-neutral-100 hover:text-white rounded border border-neutral-700 transition flex items-center gap-1 font-medium cursor-pointer"
            title="Thêm mới chứng từ (F2)"
          >
            <kbd className="text-[9px] py-0 px-1">F2</kbd>
            <span>Thêm</span>
          </button>
          <button
            onClick={() => onAction("EDIT")}
            className="px-2 py-0.5 bg-neutral-800 hover:bg-primary-700 text-neutral-100 hover:text-white rounded border border-neutral-700 transition flex items-center gap-1 font-medium cursor-pointer"
            title="Sửa chứng từ đang chọn (F3)"
          >
            <kbd className="text-[9px] py-0 px-1">F3</kbd>
            <span>Sửa</span>
          </button>
          <button
            onClick={() => onAction("DELETE")}
            className="px-2 py-0.5 bg-neutral-800 hover:bg-danger-700 text-neutral-100 hover:text-white rounded border border-neutral-700 transition flex items-center gap-1 font-medium cursor-pointer"
            title="Xóa chứng từ đang chọn (F8)"
          >
            <kbd className="text-[9px] py-0 px-1">F8</kbd>
            <span>Xóa</span>
          </button>
          <button
            onClick={() => onAction("PRINT")}
            className="px-2 py-0.5 bg-primary-700 hover:bg-primary-800 text-white rounded border border-primary-600 transition flex items-center gap-1 font-medium cursor-pointer"
          >
            <kbd className="bg-primary-800 text-white border-primary-600 text-[9px] py-0 px-1">
              F7
            </kbd>
            <span>In phiếu</span>
          </button>
          <button
            onClick={() => onAction("PREVIEW")}
            className="px-2 py-0.5 bg-neutral-800 hover:bg-primary-700 text-neutral-100 hover:text-white rounded border border-neutral-700 transition flex items-center gap-1 font-medium cursor-pointer"
            title="Mở hộp thoại xem trước khi in & tùy chọn In nợ cũ (Ctrl+F7)"
          >
            <kbd className="text-[9px] py-0 px-1">Ctrl+F7</kbd>
            <span>Xem trước</span>
          </button>
          <button
            onClick={() => onAction("FILTER")}
            className="px-2 py-0.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded border border-neutral-700 transition flex items-center gap-1 cursor-pointer"
          >
            <kbd className="text-[9px] py-0 px-1">F9</kbd>
            <span>Lọc dữ liệu</span>
          </button>
        </div>

        {/* Nhóm tiện ích và thoát */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="px-2.5 py-0.5 bg-neutral-800 hover:bg-primary-700 text-neutral-200 hover:text-white rounded border border-neutral-700 transition flex items-center gap-1 font-medium cursor-pointer"
            title="Xem hướng dẫn tất cả phím tắt của ứng dụng"
          >
            <Keyboard className="w-3.5 h-3.5 text-primary-300" />
            <span>Phím tắt</span>
          </button>
          <button
            onClick={() => onAction("ESCAPE")}
            className="px-2.5 py-0.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 hover:text-white rounded border border-neutral-700 transition flex items-center gap-1 font-medium cursor-pointer"
          >
            <kbd className="text-[9px] py-0 px-1">Esc</kbd>
            <span>Quay ra</span>
          </button>
        </div>
      </div>
    </footer>
  );
};
