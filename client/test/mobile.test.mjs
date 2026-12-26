import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_DATA, DEMO_PROPERTY, DEMO_PROPERTY_REGISTRY, NAV_ITEMS, demoPropertyLookup, flatKey, hasFlat, propertyAccount, propertyDate, reminderReady } from '../src/mobile/data.js';

test('mobile owner options and separate accounts screens are discoverable', () => {
  for (const item of ['property', 'dues', 'receipts', 'rates', 'export', 'approvals']) assert(NAV_ITEMS.some(nav => nav.id === item));
  assert.equal(NAV_ITEMS.find(nav => nav.id === 'property').label, 'Owner');
});

test('property lookup normalizes flat numbers and returns registry details', () => {
  assert.equal(flatKey(' a - 103 '), 'A-103');
  assert.deepEqual(demoPropertyLookup(' a - 103 '), DEMO_PROPERTY_REGISTRY['A-103']);
  assert.equal(demoPropertyLookup('Z-999').found, false);
  assert.equal(demoPropertyLookup('Z-999').committee[0].name, 'RWA office');
});

test('property access distinguishes members from committee accounts and missing flats', () => {
  assert.equal(hasFlat({ flat: '-' }), false);
  assert.equal(hasFlat({ flat: 'A-103' }), true);
  assert.equal(propertyAccount({ role: 'owner' }), true);
  assert.equal(propertyAccount({ role: 'visitor' }), true);
  assert.equal(propertyAccount({ role: 'rwa_admin' }), false);
  assert.equal(propertyAccount({ role: 'secretary' }), false);
});

test('demo properties and dues can be scoped to the selected main flat', () => {
  assert.deepEqual(DEMO_PROPERTY.properties, ['A-103', 'B-204']);
  assert(DEMO_DATA.dues.some(due => due.flat === 'A-103'));
  assert(DEMO_DATA.dues.some(due => due.flat === 'B-204'));
  assert.equal(DEMO_PROPERTY.familyRequests.length, 1);
});

test('date and reminder helpers preserve the 24-hour request rule', () => {
  assert.equal(propertyDate('2018-05-12'), '12 May 2018');
  assert.equal(propertyDate(''), 'Not recorded yet');
  assert.equal(reminderReady(null), true);
  assert.equal(reminderReady(new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString()), false);
  assert.equal(reminderReady(new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()), true);
});
