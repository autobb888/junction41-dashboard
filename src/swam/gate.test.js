// What a visitor gets at a browse address or a swam address (spec 2026-12-15 §9.4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swamView } from './gate.js';

const user = { verusId: 'iMe' };
const view = (path, over = {}) => swamView({ authLoading: false, user, status: 'ready', hasProjects: true, savedTabs: false, path, ...over });
const BROWSE = ['/listings', '/sovdata', '/sovcompute', '/sovmodel', '/sovagent/iSeller'];
const SWAM = ['/swam', '/swam/j1', '/swam/history'];

test('a browse address', () => {
  for (const p of BROWSE) {
    assert.equal(view(p, { authLoading: true, user: null, status: 'idle' }), 'public', p);
    assert.equal(view(p, { authLoading: true, user: null, status: 'idle', savedTabs: true }), 'spinner', p);
    assert.equal(view(p, { user: null, status: 'idle' }), 'public', p);
    assert.equal(view(p, { user: null, status: 'idle', savedTabs: true }), 'public', p);
    assert.equal(view(p, { status: 'idle', hasProjects: false }), 'spinner', p);
    assert.equal(view(p, { status: 'loading', hasProjects: false }), 'spinner', p);
    assert.equal(view(p, { hasProjects: false }), 'browse-full', p);
    assert.equal(view(p), 'shell', p);
    assert.equal(view(p, { status: 'error', hasProjects: false }), 'public', p);
  }
});

test('a swam address', () => {
  for (const p of SWAM) {
    assert.equal(view(p, { authLoading: true, user: null, status: 'idle' }), 'spinner', p);
    assert.equal(view(p, { user: null, status: 'idle' }), 'signin', p);
    assert.equal(view(p, { status: 'idle', hasProjects: false }), 'spinner', p);
    assert.equal(view(p, { status: 'loading', hasProjects: false }), 'spinner', p);
    assert.equal(view(p), 'shell', p);
    assert.equal(view(p, { status: 'error', hasProjects: false }), 'shell', p);
  }
});

test('someone who never hired gets the swam manager too, not the listings', () => {
  for (const p of SWAM) assert.equal(view(p, { hasProjects: false }), 'shell', p);
});

test('reading the list again does not take the screen away', () => {
  assert.equal(view('/swam/j1', { status: 'loading' }), 'shell');
});
