interface AndroidPrintBridge {
  print: (jobName?: string) => void;
}

declare global {
  interface Window {
    AndroidPrint?: AndroidPrintBridge;
    __onAndroidPrintFinished?: () => void;
  }
}

/**
 * Triggers printing across both web browsers and the native Android app (Capacitor WebView).
 * On Android, WebView ignores window.print(), so this delegates to the native AndroidPrint
 * PrintManager bridge and waits for onFinish() before running onAfterPrint cleanup.
 */
export function triggerPrint(jobName = 'AgroSync-Document', onAfterPrint?: () => void): void {
  const androidBridge = window.AndroidPrint;
  if (androidBridge && typeof androidBridge.print === 'function') {
    let cleanedUp = false;
    const finish = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      window.__onAndroidPrintFinished = undefined;
      onAfterPrint?.();
    };

    if (onAfterPrint) {
      window.__onAndroidPrintFinished = finish;
    }

    try {
      androidBridge.print(jobName);
    } catch {
      finish();
    }
    return;
  }

  // Standard web browser print flow
  if (onAfterPrint) {
    const cleanup = () => {
      window.removeEventListener('afterprint', cleanup);
      onAfterPrint();
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Fallback in case a browser does not fire afterprint consistently
    window.setTimeout(cleanup, 3000);
    return;
  }

  window.print();
}
