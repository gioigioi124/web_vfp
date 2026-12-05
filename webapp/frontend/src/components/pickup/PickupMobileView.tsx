import React from "react";
import { Check, RefreshCw } from "lucide-react";
import { PickupItem, PickupSlip } from "../../types/pickup";
import { formatDate, formatQuantity } from "../../lib/format";

interface PickupMobileViewProps {
  mobileTab: "slips" | "items";
  setMobileTab: React.Dispatch<React.SetStateAction<"slips" | "items">>;
  filteredSlips: PickupSlip[];
  selectedStts: Set<string>;
  activeStt: string | null;
  activeItems: PickupItem[];
  allSelected: boolean;
  loading: boolean;
  loadingDetail: boolean;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  onSetActiveStt: (stt: string) => void;
  onToggleSelect: (stt: string) => void;
}

export const PickupMobileTabs: React.FC<{
  mobileTab: "slips" | "items";
  setMobileTab: React.Dispatch<React.SetStateAction<"slips" | "items">>;
  slipsCount: number;
  itemsCount: number;
}> = ({ mobileTab, setMobileTab, slipsCount, itemsCount }) => (
  <div className="grid grid-cols-2 border-b border-neutral-200 bg-neutral-50 shrink-0 text-xs font-semibold">
    <button
      type="button"
      onClick={() => setMobileTab("slips")}
      className={`py-2.5 text-center border-b-2 transition-colors ${
        mobileTab === "slips"
          ? "border-primary-700 text-primary-800 bg-white"
          : "border-transparent text-neutral-500"
      }`}
    >
      Phiếu kho ({slipsCount})
    </button>
    <button
      type="button"
      onClick={() => setMobileTab("items")}
      className={`py-2.5 text-center border-b-2 transition-colors ${
        mobileTab === "items"
          ? "border-primary-700 text-primary-800 bg-white"
          : "border-transparent text-neutral-500"
      }`}
    >
      Chi tiết hàng ({itemsCount})
    </button>
  </div>
);

export const PickupMobileView: React.FC<Omit<PickupMobileViewProps, "setMobileTab"> & {
  setMobileTab: React.Dispatch<React.SetStateAction<"slips" | "items">>;
}> = ({
  mobileTab,
  setMobileTab,
  filteredSlips,
  selectedStts,
  activeStt,
  activeItems,
  allSelected,
  loading,
  loadingDetail,
  onSelectAll,
  onDeselectAll,
  onSetActiveStt,
  onToggleSelect,
}) => {
  if (mobileTab === "slips") {
    return (
      <div className="flex-1 overflow-y-auto space-y-2">
        {filteredSlips.length > 0 && (
          <div className="flex items-center justify-between px-1 text-xs">
            <button
              type="button"
              onClick={() => (allSelected ? onDeselectAll() : onSelectAll())}
              className="text-primary-700 font-semibold py-1"
            >
              {allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
            </button>
            <span className="text-neutral-500">
              Chạm checkbox để chọn lấy · Chạm thẻ để xem hàng
            </span>
          </div>
        )}
        {loading && filteredSlips.length === 0 ? (
          <div className="py-12 text-center text-xs text-neutral-500">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary-600" />
            Đang tải danh sách phiếu kho...
          </div>
        ) : filteredSlips.length === 0 ? (
          <div className="py-12 text-center text-xs text-neutral-500 bg-white rounded-lg border border-neutral-200">
            Không có phiếu kho nào phù hợp.
          </div>
        ) : (
          filteredSlips.map((slip) => {
            const checked = selectedStts.has(slip.stt);
            const isActive = activeStt === slip.stt;
            return (
              <div
                key={slip.stt}
                onClick={() => {
                  onSetActiveStt(slip.stt);
                  setMobileTab("items");
                }}
                className={`bg-white rounded-xl border p-3 shadow-sm transition-colors ${
                  isActive
                    ? "border-primary-500 ring-1 ring-primary-400"
                    : checked
                      ? "border-emerald-400 bg-emerald-50/30"
                      : "border-neutral-200"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(slip.stt);
                      onSetActiveStt(slip.stt);
                    }}
                    aria-label={`Chọn phiếu ${slip.so_ct}`}
                    className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${
                      checked
                        ? "bg-primary-700 border-primary-700 text-white"
                        : "bg-white border-neutral-300"
                    }`}
                  >
                    {checked && <Check className="w-4 h-4" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-primary-800 text-sm">
                        {slip.so_ct}
                      </span>
                      <span className="font-mono text-xs text-neutral-500">
                        {formatDate(slip.ngay_ct)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-neutral-800 truncate mt-0.5">
                      {slip.ten_dt || slip.ma_dt || "—"}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-neutral-500">
                      <span className="truncate">
                        {slip.ma_xe ? `Xe: ${slip.ma_xe}` : slip.dia_chi || "—"}
                      </span>
                      <span className="font-mono font-semibold text-neutral-700 shrink-0">
                        {slip.total_items} dòng ·{" "}
                        {formatQuantity(slip.total_so_tam)} tấm
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto space-y-2">
      {loadingDetail ? (
        <div className="py-12 text-center text-xs text-neutral-500">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary-600" />
          Đang tải chi tiết hàng hóa...
        </div>
      ) : activeItems.length === 0 ? (
        <div className="py-12 text-center text-xs text-neutral-500 bg-white rounded-lg border border-neutral-200">
          Chưa có dòng hàng hóa cho phiếu đang chọn.
        </div>
      ) : (
        activeItems.map((it, idx) => (
          <div
            key={`${it.stt}-${it.stt0}-${idx}`}
            className="bg-white rounded-xl border border-neutral-200 p-3 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-xs text-primary-800">
                #{idx + 1} · {it.ma_vt}
              </span>
              <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700">
                Kho: {it.ma_kho}
              </span>
            </div>
            <div className="text-xs font-semibold text-neutral-900 mt-1">
              {it.ten_vt}
            </div>
            <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-neutral-100 text-[11px]">
              <div>
                <div className="text-neutral-500">Số tấm</div>
                <div className="font-mono font-bold text-amber-800">
                  {formatQuantity(it.so_tam)}
                </div>
              </div>
              <div>
                <div className="text-neutral-500">Hệ số</div>
                <div className="font-mono font-semibold text-neutral-800">
                  {formatQuantity(it.he_so8)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-neutral-500">
                  SL ({it.dvt_ban || it.dvt})
                </div>
                <div className="font-mono font-bold text-primary-800">
                  {formatQuantity(it.so_luong9)}
                </div>
              </div>
            </div>
          </div>
        ))
      )}
    </div>
  );
};
