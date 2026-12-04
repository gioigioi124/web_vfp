import { useEffect, RefObject } from "react";

interface ModalStackEntry {
  id: number;
  ref?: RefObject<HTMLElement | null>;
}

/**
 * Khóa modal toàn cục theo dạng stack LIFO:
 * - Giúp tầng ngoài biết có modal nào đang mở (`isModalOpen`) và modal nào ở đỉnh (`isTopModal`).
 * - Giúp ngăn lỗi bấm Esc đóng modal con (VD: máy tính Alt+C, dropdown lookup) bị lọt
 *   xuống làm đóng luôn modal cha nằm bên dưới.
 */
let nextModalId = 1;
const modalStack: ModalStackEntry[] = [];
let dropdownOpenCount = 0;

export function pushModal(containerRef?: RefObject<HTMLElement | null>): number {
  const id = nextModalId++;
  modalStack.push({ id, ref: containerRef });
  return id;
}

export function popModal(id?: number): void {
  if (id !== undefined) {
    const idx = modalStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      modalStack.splice(idx, 1);
      return;
    }
  }
  modalStack.pop();
}

export function isModalOpen(): boolean {
  return modalStack.length > 0;
}

/** Trả về true nếu containerRef chính là modal đang nằm trên cùng của stack. */
export function isTopModal(
  containerRef?: RefObject<HTMLElement | null> | null,
): boolean {
  if (modalStack.length === 0 || !containerRef) return false;
  const top = modalStack[modalStack.length - 1];
  if (top.ref === containerRef) return true;
  const el = containerRef.current;
  return Boolean(el && top.ref?.current === el);
}

/** Theo dõi số dropdown Autocomplete / VfpLookupCell đang mở. */
export function pushDropdown(): void {
  dropdownOpenCount += 1;
}

export function popDropdown(): void {
  dropdownOpenCount = Math.max(0, dropdownOpenCount - 1);
}

export function isDropdownOpen(): boolean {
  return dropdownOpenCount > 0;
}

/**
 * Kiểm tra modal hiện tại có được phép xử lý phím Esc hay không:
 * - Phải là modal trên cùng của stack (không bị modal khác / máy tính đè lên).
 * - Không có dropdown gợi ý đang mở (trừ khi modal con như Máy tính bỏ qua check này).
 */
export function canModalHandleEscape(
  containerRef?: RefObject<HTMLElement | null> | null,
  options?: { ignoreDropdowns?: boolean },
): boolean {
  if (!isTopModal(containerRef)) return false;
  if (!options?.ignoreDropdowns && isDropdownOpen()) return false;
  return true;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isVisibleFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute("disabled") || el.getAttribute("aria-hidden") === "true") {
    return false;
  }
  return el.offsetParent !== null || el.getClientRects().length > 0;
}

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isVisibleFocusable,
  );
}

/**
 * Gắn hành vi modal cho một dialog:
 * - Tăng/giảm bộ đếm modal (để tầng ngoài biết mà khóa phím).
 * - Lưu và khôi phục focus của phần tử trước khi mở dialog.
 * - Tự focus phần tử `[data-autofocus]` (hoặc phần tử focusable đầu tiên).
 * - Giữ focus (Tab/Shift+Tab) luẩn quẩn trong dialog kể cả khi focus đang ở body.
 */
export function useModalLock(
  isOpen: boolean,
  containerRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    pushModal(containerRef);
    const modalId = modalStack[modalStack.length - 1]?.id;

    // Focus phần tử ưu tiên sau khi dialog render xong.
    const timer = setTimeout(() => {
      const root = containerRef?.current ?? null;
      if (!root) return;
      const preferred =
        root.querySelector<HTMLElement>("[data-autofocus]") ??
        getFocusable(root)[0];
      if (preferred && isVisibleFocusable(preferred)) {
        preferred.focus();
      } else {
        getFocusable(root)[0]?.focus();
      }
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !isTopModal(containerRef)) return;
      const root = containerRef?.current ?? null;
      if (!root) return;
      const focusables = getFocusable(root);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const insideRoot = active !== null && root.contains(active);

      if (!insideRoot) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown, true);
      popModal(modalId);
      if (previouslyFocused && previouslyFocused.isConnected) {
        requestAnimationFrame(() => {
          if (previouslyFocused.isConnected) {
            previouslyFocused.focus({ preventScroll: true });
          }
        });
      }
    };
  }, [isOpen, containerRef]);
}
