import React from "react";
import { GripHorizontal } from "lucide-react";

export interface SplitPaneDividerProps {
  onPointerDown: (e: React.PointerEvent) => void;
  onDoubleClick?: () => void;
  title?: string;
  leftContent?: React.ReactNode;
  rightContent?: React.ReactNode;
  showGrip?: boolean;
  className?: string;
}

/**
 * Thanh kéo chia tỷ lệ Master / Detail chuẩn toàn hệ thống.
 * Vùng nội dung trái/phải tự động stopPropagation để không kích hoạt drag nhầm khi bấm nút hoặc phân trang.
 */
export const SplitPaneDivider: React.FC<SplitPaneDividerProps> = ({
  onPointerDown,
  onDoubleClick,
  title = "Kéo lên/xuống để thay đổi tỷ lệ bảng (nhấp đúp để đặt lại mặc định)",
  leftContent,
  rightContent,
  showGrip = true,
  className = "",
}) => {
  return (
    <div
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      title={title}
      className={`bg-gradient-to-r from-neutral-200 via-neutral-100 to-neutral-200 hover:from-primary-100 hover:via-neutral-100 hover:to-primary-100 px-2.5 py-0.5 flex items-center justify-between gap-2 border-y border-neutral-300 flex-shrink-0 cursor-row-resize touch-none transition-colors ${className}`}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        {showGrip && (
          <GripHorizontal className="w-3.5 h-3.5 text-neutral-400 shrink-0 cursor-row-resize" />
        )}
        {leftContent ? (
          <div
            className="flex items-center gap-1.5 min-w-0 cursor-default"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {leftContent}
          </div>
        ) : null}
      </div>
      {rightContent ? (
        <div
          className="flex items-center gap-2 shrink-0 cursor-default"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {rightContent}
        </div>
      ) : null}
    </div>
  );
};
