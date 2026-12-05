import React, { useMemo } from "react";
import { Filter, X } from "lucide-react";
import { VoucherFilterParams } from "../../types/voucher";
import { formatDate, getTodayDate } from "../../lib/format";

interface ActiveFilterBarProps {
  filters: VoucherFilterParams;
  onApplyFilter: (patch: Partial<VoucherFilterParams>) => void;
}

export const ActiveFilterBar: React.FC<ActiveFilterBarProps> = ({
  filters,
  onApplyFilter,
}) => {
  const chips = useMemo(() => {
    const today = getTodayDate();
    const list: Array<{ key: string; label: string; onClear: () => void }> = [];
    const d1 = filters.ngay_ct1 || "";
    const d2 = filters.ngay_ct2 || "";
    if (d1 !== today || d2 !== today) {
      const dateLabel =
        !d1 && !d2
          ? "Ngày: Tất cả"
          : d1 && d2 && d1 === d2
            ? `Ngày: ${formatDate(d1)}`
            : `Ngày: ${d1 ? formatDate(d1) : "…"} → ${d2 ? formatDate(d2) : "…"}`;
      list.push({
        key: "date",
        label: dateLabel,
        onClear: () => onApplyFilter({ ngay_ct1: today, ngay_ct2: today }),
      });
    }
    if (filters.ma_dt?.trim()) {
      list.push({
        key: "ma_dt",
        label: `KH: ${filters.ma_dt.trim().toUpperCase()}`,
        onClear: () => onApplyFilter({ ma_dt: "" }),
      });
    }
    if (filters.dien_giai?.trim()) {
      list.push({
        key: "dien_giai",
        label: `Diễn giải: ${filters.dien_giai.trim()}`,
        onClear: () => onApplyFilter({ dien_giai: "" }),
      });
    }
    if (filters.so_ct1?.trim() || filters.so_ct2?.trim()) {
      list.push({
        key: "so_ct",
        label: `Số phiếu: ${filters.so_ct1?.trim() || "…"} → ${filters.so_ct2?.trim() || "…"}`,
        onClear: () => onApplyFilter({ so_ct1: "", so_ct2: "" }),
      });
    }
    if (filters.ma_kho?.trim()) {
      list.push({
        key: "ma_kho",
        label: `Kho: ${filters.ma_kho.trim().toUpperCase()}`,
        onClear: () => onApplyFilter({ ma_kho: "" }),
      });
    }
    if (filters.ma_vt?.trim()) {
      list.push({
        key: "ma_vt",
        label: `Vật tư: ${filters.ma_vt.trim().toUpperCase()}`,
        onClear: () => onApplyFilter({ ma_vt: "" }),
      });
    }
    if (filters.ma_tte?.trim()) {
      list.push({
        key: "ma_tte",
        label: `Tiền tệ: ${filters.ma_tte.trim().toUpperCase()}`,
        onClear: () => onApplyFilter({ ma_tte: "" }),
      });
    }
    return list;
  }, [filters, onApplyFilter]);

  if (chips.length === 0) return null;

  const handleClearAll = () => {
    const today = getTodayDate();
    onApplyFilter({
      ngay_ct1: today,
      ngay_ct2: today,
      ma_dt: "",
      dien_giai: "",
      so_ct1: "",
      so_ct2: "",
      ma_kho: "",
      ma_vt: "",
      ma_tte: "",
    });
  };

  return (
    <div className="bg-primary-50/70 border-b border-primary-200/80 px-3.5 py-1 flex items-center flex-wrap gap-1.5 text-[11px] flex-shrink-0">
      <span className="inline-flex items-center gap-1 text-primary-800 font-semibold mr-0.5">
        <Filter className="w-3 h-3" />
        Đang lọc:
      </span>
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex items-center gap-1 bg-white border border-primary-200 text-primary-900 px-2 py-0.5 rounded-full shadow-sm font-medium"
        >
          <span>{chip.label}</span>
          <button
            type="button"
            onClick={chip.onClear}
            className="text-primary-500 hover:text-danger-600 cursor-pointer"
            title={`Bỏ lọc ${chip.label}`}
            aria-label={`Bỏ lọc ${chip.label}`}
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
      {chips.length >= 2 && (
        <button
          type="button"
          onClick={handleClearAll}
          className="ml-1 text-primary-700 hover:text-danger-700 underline font-medium cursor-pointer"
        >
          Xóa bộ lọc
        </button>
      )}
    </div>
  );
};
