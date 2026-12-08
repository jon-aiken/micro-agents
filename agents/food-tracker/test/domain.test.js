import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FoodTracker } from '../src/domain.js';
const at = '2026-12-08T12:00:00Z';
const proposal = () => ({ eventId: 'msg-1', source: { imageRef: 'fixture:meal', text: 'lunch' }, receivedAt: at, assessment: { items: [{ name: 'salmon', calories: null }], model: 'fixture' } });

test('correction preserves proposal and supports later recall', () => {
  const tracker = new FoodTracker(); const meal = tracker.propose('alice', proposal());
  tracker.correct('alice', meal.id, { items: [{ name: 'chicken' }], at });
  const recalled = tracker.get('alice', meal.id);
  assert.equal(recalled.assessment.items[0].name, 'salmon');
  assert.equal(recalled.currentItems[0].name, 'chicken');
  assert.equal(recalled.corrections[0].previousItems[0].name, 'salmon');
  assert.equal(recalled.occurredAt, null);
  assert.equal(recalled.currentItems[0].calories, null);
});

test('repeat delivery does not create a second meal', () => {
  const tracker = new FoodTracker();
  assert.equal(tracker.propose('alice', proposal()).id, tracker.propose('alice', proposal()).id);
  assert.equal(tracker.list('alice').length, 1);
});

test('scope protects read and correction and deduplicates independently', () => {
  const tracker = new FoodTracker(); const meal = tracker.propose('alice', proposal());
  assert.deepEqual(tracker.list('bob'), []);
  assert.throws(() => tracker.get('bob', meal.id), /not found/);
  assert.throws(() => tracker.correct('bob', meal.id, { items: [], at }), /not found/);
  assert.notEqual(tracker.propose('bob', proposal()).id, meal.id);
});

test('invalid assessment and corrections do not change state', () => {
  const tracker = new FoodTracker(); const meal = tracker.propose('alice', proposal());
  assert.throws(() => tracker.correct('alice', meal.id, { items: [{ name: 'rice', calories: { min: 200, max: 50 } }], at }), /calorie/);
  assert.equal(tracker.get('alice', meal.id).status, 'proposed');
});
