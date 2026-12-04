// Buyer-side image OCR for SovGuard PII checks. Everything runs in the browser:
// the engine, worker and English model are self-hosted under /tesseract/
// (scripts/copy-tesseract-assets.mjs) and loaded only when a buyer attaches an image.
const BASE = `${import.meta.env.BASE_URL || '/'}tesseract/`;
const OCR_TIMEOUT_MS = 45_000;
export const MAX_OCR_BYTES = 10 * 1024 * 1024;

let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      return createWorker('eng', 1 /* OEM.LSTM_ONLY */, {
        workerPath: `${BASE}worker.min.js`,
        corePath: BASE,
        langPath: `${BASE}lang`,
        gzip: false,
        workerBlobURL: false, // same-origin worker: CSP allows script-src 'self' only
      });
    })().catch((err) => {
      workerPromise = null; // allow a retry on the next image
      throw err;
    });
  }
  return workerPromise;
}

/** Text recognized in an image file. Rejects on failure or timeout. */
export async function ocrImageText(file) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('OCR timed out')), OCR_TIMEOUT_MS);
  });
  try {
    const worker = await Promise.race([getWorker(), timeout]);
    const { data } = await Promise.race([worker.recognize(file), timeout]);
    return data?.text || '';
  } finally {
    clearTimeout(timer);
  }
}
