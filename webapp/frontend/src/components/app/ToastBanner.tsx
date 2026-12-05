import React from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import type { ToastState } from "../../hooks/useToastNotification";

interface ToastBannerProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-4 right-4 z-[80] max-w-md px-3.5 py-2 rounded shadow-lg text-xs flex items-center gap-2 border animate-in fade-in slide-in-from-top-2 ${
        toast.type === "success"
          ? "bg-emerald-900 text-emerald-50 border-emerald-700"
          : toast.type === "error"
            ? "bg-danger-800 text-white border-danger-600"
            : toast.type === "warning"
              ? "bg-amber-800 text-amber-50 border-amber-600"
              : "bg-neutral-900 text-white border-neutral-700"
      }`}
    >
      {toast.type === "success" ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
      ) : toast.type === "error" || toast.type === "warning" ? (
        <AlertTriangle
          className={`w-4 h-4 shrink-0 ${
            toast.type === "error" ? "text-rose-200" : "text-amber-200"
          }`}
        />
      ) : (
        <Info className="w-4 h-4 text-primary-300 shrink-0" />
      )}
      <span className="leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="ml-1 text-white/70 hover:text-white cursor-pointer shrink-0"
        aria-label="Đóng thông báo"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
