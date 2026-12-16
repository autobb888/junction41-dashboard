// Test-only: a sessionStorage whose names, as in a browser, are what Object.keys gives.
export const fakeStorage = () => Object.defineProperties({}, {
  getItem: { value(name) { return Object.hasOwn(this, name) ? this[name] : null; } },
  setItem: { value(name, text) { this[name] = String(text); } },
  removeItem: { value(name) { delete this[name]; } },
});
