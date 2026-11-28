import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromeVisualBrowserArgs } from '../archify/bin/visual-check.mjs';

test('the visual-check browser stays silent while Story audio plays', () => {
  assert.ok(chromeVisualBrowserArgs('/tmp/archify-profile').includes('--mute-audio'));
});
