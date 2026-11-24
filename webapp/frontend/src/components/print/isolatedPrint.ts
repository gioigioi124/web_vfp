function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function waitForStylesheets(doc: Document, timeoutMs: number = 800): Promise<void> {
  const links = Array.from(doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).filter(
    (link) => !link.sheet,
  );
  if (links.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    let remaining = links.length;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    const onOne = () => {
      remaining -= 1;
      if (remaining <= 0) finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    links.forEach((link) => {
      link.addEventListener("load", onOne, { once: true });
      link.addEventListener("error", onOne, { once: true });
    });
  });
}

function waitForImages(root: HTMLElement, timeoutMs: number = 500): Promise<void> {
  const imgs = Array.from(root.querySelectorAll("img")).filter((img) => !img.complete);
  if (imgs.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    let remaining = imgs.length;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };
    const onOne = () => {
      remaining -= 1;
      if (remaining <= 0) finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    imgs.forEach((img) => {
      img.addEventListener("load", onOne, { once: true });
      img.addEventListener("error", onOne, { once: true });
    });
  });
}

function waitForFonts(doc: Document, timeoutMs: number = 300): Promise<void> {
  const fontSet = (doc as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
  if (!fontSet?.ready) return Promise.resolve();
  return Promise.race([
    fontSet.ready.then(() => undefined).catch(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * In nội dung chứng từ qua một `<iframe>` ẩn biệt lập để trình duyệt không áp
 * `@media print` lên cửa sổ chính (tránh giật layout, ẩn sidebar rồi hiện lại
 * hoặc nháy màn hình khi mở/hủy hộp thoại in).
 */
export function printElementInIsolatedFrame(
  sourceEl: HTMLElement,
  options?: {
    onAfterPrint?: () => void;
    restoreFocus?: boolean;
  },
): () => void {
  const onAfterPrint = options?.onAfterPrint;
  const shouldRestoreFocus = options?.restoreFocus ?? true;
  const previouslyFocused =
    shouldRestoreFocus && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

  let cancelled = false;
  let cleanedUp = false;
  let fallbackTimer: number | null = null;
  let rafId1: number | null = null;
  let rafId2: number | null = null;

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  iframe.style.position = "fixed";
  iframe.style.left = "-9999px";
  iframe.style.top = "0";
  iframe.style.width = "210mm";
  iframe.style.height = "1px";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  const removeIframeAndRestoreFocus = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
    if (previouslyFocused && previouslyFocused.isConnected) {
      previouslyFocused.focus({ preventScroll: true });
    }
  };

  let detachPrintListeners: (() => void) | null = null;

  const cancel = () => {
    cancelled = true;
    if (rafId1 !== null) window.cancelAnimationFrame(rafId1);
    if (rafId2 !== null) window.cancelAnimationFrame(rafId2);
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    detachPrintListeners?.();
    if (!cleanedUp) {
      cleanedUp = true;
      removeIframeAndRestoreFocus();
    }
  };

  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) {
    removeIframeAndRestoreFocus();
    const onParentAfterPrint = () => {
      window.removeEventListener("afterprint", onParentAfterPrint);
      if (!cancelled) onAfterPrint?.();
    };
    window.addEventListener("afterprint", onParentAfterPrint, { once: true });
    window.print();
    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", onParentAfterPrint);
    };
  }

  doc.open();
  doc.write(
    `<!doctype html><html lang="vi"><head><meta charset="UTF-8"><base href="${escapeHtml(window.location.origin)}/"><title>${escapeHtml(document.title || "In chứng từ")}</title></head><body style="margin:0;padding:0;background:#fff;"></body></html>`,
  );
  doc.close();

  const styleNodes = document.head.querySelectorAll('link[rel="stylesheet"], style');
  styleNodes.forEach((node) => {
    if (node instanceof HTMLLinkElement) {
      const clonedLink = doc.createElement("link");
      clonedLink.rel = "stylesheet";
      clonedLink.href = node.href;
      if (node.media) clonedLink.media = node.media;
      doc.head.appendChild(clonedLink);
    } else {
      doc.head.appendChild(doc.importNode(node, true));
    }
  });

  const cloned = doc.importNode(sourceEl, true) as HTMLElement;
  cloned.removeAttribute("aria-hidden");
  cloned.style.position = "static";
  cloned.style.left = "auto";
  cloned.style.top = "auto";
  cloned.style.opacity = "1";
  cloned.style.visibility = "visible";
  cloned.style.pointerEvents = "auto";
  cloned.style.width = "100%";
  cloned.style.maxWidth = "none";
  cloned.style.margin = "0";
  cloned.style.padding = "0";
  cloned.style.border = "none";
  cloned.style.boxShadow = "none";
  doc.body.appendChild(cloned);

  void Promise.all([
    waitForStylesheets(doc),
    waitForImages(cloned),
    waitForFonts(doc),
  ]).then(() => {
    if (cancelled) return;

    rafId1 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      rafId2 = window.requestAnimationFrame(() => {
        if (cancelled) return;

        let enteredPrint = false;
        const mql =
          typeof win.matchMedia === "function" ? win.matchMedia("print") : null;

        const finish = () => {
          if (cleanedUp) return;
          cleanedUp = true;
          if (fallbackTimer !== null) {
            window.clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          detachPrintListeners?.();
          window.setTimeout(removeIframeAndRestoreFocus, 0);
          if (!cancelled) {
            onAfterPrint?.();
          }
        };

        const onMediaChange = (e: MediaQueryListEvent) => {
          if (e.matches) {
            enteredPrint = true;
          } else if (enteredPrint) {
            finish();
          }
        };

        detachPrintListeners = () => {
          win.removeEventListener("afterprint", finish);
          mql?.removeEventListener?.("change", onMediaChange);
        };

        win.addEventListener("afterprint", finish, { once: true });
        mql?.addEventListener?.("change", onMediaChange);

        const printStart = Date.now();
        win.focus();
        win.print();

        // Trên Chromium desktop, win.print() chặn đồng bộ cho tới khi người dùng đóng hộp thoại in.
        if (Date.now() - printStart > 150 && !cleanedUp) {
          fallbackTimer = window.setTimeout(finish, 80);
        }
      });
    });
  });

  return cancel;
}
