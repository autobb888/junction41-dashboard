// Test-only: a sessionStorage whose names, as in a browser, are what Object.keys gives. It takes nothing more while `isFull()`.
export const fakeStorage = (isFull = () => false) => Object.defineProperties({}, {
  getItem: { value(name) { return Object.hasOwn(this, name) ? this[name] : null; } },
  setItem: { value(name, text) {
    if (isFull()) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this[name] = String(text);
  } },
  removeItem: { value(name) { delete this[name]; } },
});
