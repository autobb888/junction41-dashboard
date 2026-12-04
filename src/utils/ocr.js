// Buyer-side image OCR for SovGuard PII checks. Everything runs in the browser:
// the engine, worker and English model are self-hosted under /tesseract/
// (scripts/copy-tesseract-assets.mjs) and loaded only when a buyer attaches an image.
const BASE = `${import.meta.env.BASE_URL || '/'}tesseract/`;
// First use downloads ~9MB (engine + model), so loading gets its own budget.
const LOAD_TIMEOUT_MS = 120_000;
const RECOGNIZE_TIMEOUT_MS = 45_000;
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
        errorHandler: () => {}, // failures surface as rejected promises below
      });
    })().catch((err) => {
      workerPromise = null; // allow a retry on the next image
      throw err;
    });
  }
  return workerPromise;
}

// Drop a stuck or crashed worker so the next image starts a fresh one.
function resetWorker(worker) {
  workerPromise = null;
  try { worker?.terminate(); } catch { /* already gone */ }
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Text recognized in an image file. Rejects on failure or timeout. */
export async function ocrImageText(file) {
  const worker = await withTimeout(getWorker(), LOAD_TIMEOUT_MS, 'OCR load');
  try {
    const { data } = await withTimeout(worker.recognize(file), RECOGNIZE_TIMEOUT_MS, 'OCR');
    return data?.text || '';
  } catch (err) {
    resetWorker(worker);
    throw err;
  }
}
