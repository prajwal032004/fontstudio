"use client";

/**
 * Lazy client-only OpenCV.js loader.
 *
 * Loads the self-hosted `/vendor/opencv.js` script on demand in the browser
 * so SSR and non-imaging routes never bundle or parse the 13 MB WASM runtime.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedCv: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let loadingPromise: Promise<any> | null = null;

export async function loadOpenCV() {
  if (typeof window === "undefined") return null;
  if (cachedCv) return cachedCv;
  if (loadingPromise) return loadingPromise;

  loadingPromise = new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const win = window as any;
    const finishIfReady = () => {
      if (win.cv?.Mat) {
        cachedCv = win.cv;
        resolve(win.cv);
        return true;
      }
      return false;
    };

    if (finishIfReady()) return;

    const existing = document.querySelector<HTMLScriptElement>('script[data-opencv="true"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "/vendor/opencv.js";
      script.async = true;
      script.dataset.opencv = "true";
      script.onload = () => {
        if (finishIfReady()) return;
        const cvObj = win.cv;
        if (cvObj && typeof cvObj.then === "function") {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          cvObj.then((inst: any) => {
            cachedCv = inst;
            resolve(inst);
          });
        } else if (cvObj) {
          cvObj.onRuntimeInitialized = () => {
            cachedCv = cvObj;
            resolve(cvObj);
          };
        } else {
          resolve(null);
        }
      };
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    }

    setTimeout(() => {
      if (!cachedCv) resolve(null);
    }, 15000);
  });

  return loadingPromise;
}
