// When the page asks for the way into a rented computer. What it shows of it is in swam/computerHire.test.js.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeTimers, loadForMount } from '../test-utils/mountHooks.js';

const PROBE = `
  import { useComputerAccess } from './hooks/useComputerAccess';
  export default function Probe({ hire }) { return useComputerAccess({ id: 'j1', status: 'in_progress' }, hire).is; }`;
const STUBS = { './useHireFailed': 'export const useHireFailed = () => () => {};' };
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => { setTimeout(r, 0); }); };

let clock;
beforeEach(() => { clock = installFakeTimers(Date.parse('2026-12-28T12:00:00Z')); });
afterEach(() => { clock.restore(); });

test('it asks for nothing before this browser has read that the seller took the hire, and then by itself', async () => {
  const asked = [];
  const hire = (seller) => ({ seller, items: [], access: async (isPressed) => { asked.push(isPressed); return { is: 'none' }; } });
  const m = (await loadForMount(null, { source: PROBE, stubs: STUBS }))({ hire: hire(null) });
  await flush();
  assert.deepEqual([m.text(), asked], ['looking', []]);
  m.rerender({ hire: hire('taken') });
  await flush();
  assert.deepEqual([m.text(), asked], ['none', [false]]);
  m.unmount();
});
