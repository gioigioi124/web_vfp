import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  hasNext?: boolean;
  loading?: boolean;
  totalRecords?: number;
  onChangePage: (page: number) => void;
  className?: string;
}

/**
 * Bộ nút phân trang gọn dùng chung trên thanh splitter hoặc footer bảng Excel.
 */
export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  totalPages,
  hasNext,
  loading = false,
  totalRecords,
  onChangePage,
  className = "",
}) => {
  const safeTotalPages = Math.max(1, totalPages || 1);
  const canPrev = page > 1 && !loading;
  const canNext = (hasNext ?? page < safeTotalPages) && !loading;

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <span className="text-neutral-600 text-[11px] font-mono tabular-nums mr-0.5">
        Trang {page} / {safeTotalPages}
        {typeof totalRecords === "number" ? ` (${totalRecords})` : ""}
      </span>
      <Button
        variant="outline"
        size="sm"
        className="h-5 px-1.5"
        onClick={() => onChangePage(page - 1)}
        disabled={!canPrev}
        title="Trang trước"
      >
        <ChevronLeft className="w-3 h-3" />
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-5 px-1.5"
        onClick={() => onChangePage(page + 1)}
        disabled={!canNext}
        title="Trang sau"
      >
        <ChevronRight className="w-3 h-3" />
      </Button>
    </div>
  );
};
