import React from "react";
import { Trash2, X } from "lucide-react";
import { VoucherHeader } from "../../types/voucher";
import { formatDate } from "../../lib/format";

export type DeleteVoucherTarget = Pick<
  VoucherHeader,
  "stt" | "so_ct" | "ma_dt" | "ten_dt" | "ngay_ct"
> & {
  dbMode: "sales" | "warehouse";
  fromPickup?: boolean;
};

interface DeleteVoucherModalProps {
  deleteTarget: DeleteVoucherTarget | null;
  dialogRef: React.RefObject<HTMLDivElement>;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DeleteVoucherModal: React.FC<DeleteVoucherModalProps> = ({
  deleteTarget,
  dialogRef,
  onCancel,
  onConfirm,
}) => {
  if (!deleteTarget) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-[2px]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Xác nhận xóa chứng từ"
        className="bg-white rounded shadow-2xl border border-neutral-300 w-[440px] overflow-hidden animate-in fade-in zoom-in-95"
      >
        <div className="bg-danger-700 text-white px-4 py-2.5 flex items-center justify-between shadow">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4" />
            <span className="font-bold text-sm">
              {deleteTarget.dbMode === "warehouse"
                ? "Xác nhận xóa phiếu xuất kho"
                : "Xác nhận xóa chứng từ"}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="text-white/80 hover:text-white cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 text-xs text-neutral-800 space-y-2.5">
          <p className="text-sm">
            Bạn có chắc chắn muốn xóa{" "}
            {deleteTarget.dbMode === "warehouse" ? "phiếu xuất kho" : "chứng từ"}{" "}
            số:{" "}
            <b className="font-mono text-primary-800 text-base">
              {deleteTarget.so_ct || deleteTarget.stt}
            </b>
            ?
          </p>
          <div className="bg-neutral-50 p-2.5 rounded border border-neutral-200 text-neutral-600 space-y-1">
            <div>
              Khách hàng: <b>{deleteTarget.ten_dt || deleteTarget.ma_dt}</b>
            </div>
            <div>
              Ngày lập: <b>{formatDate(deleteTarget.ngay_ct)}</b>
            </div>
          </div>
          <p className="text-danger-700 font-medium text-[11px]">
            {deleteTarget.dbMode === "warehouse"
              ? "Lưu ý: Thao tác sẽ xóa phiếu xuất kho và hoàn nhập tồn kho tương ứng (không thể hoàn tác)."
              : "Lưu ý: Thao tác sẽ hoàn nhập tồn kho và xóa các bút toán công nợ liên quan (không thể hoàn tác)."}
          </p>
        </div>
        <div className="bg-neutral-100 px-4 py-2 flex justify-end gap-2 border-t border-neutral-200">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1 bg-white border border-neutral-300 hover:bg-neutral-50 rounded text-neutral-700 font-medium text-xs cursor-pointer"
          >
            Hủy bỏ (Esc)
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3.5 py-1 bg-danger-600 hover:bg-danger-700 text-white font-semibold rounded text-xs flex items-center gap-1.5 cursor-pointer"
          >
            Xóa chứng từ (F8)
          </button>
        </div>
      </div>
    </div>
  );
};
