import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { SurrealFoodTracker } from '../src/surreal-store.js';

const url = process.env.TEST_SURREAL_URL;
test('SurrealDB persists scoped proposals and corrections across connections', { skip: !url }, async () => {
  const config = { url, namespace: 'food_test', database: 'demo', username: process.env.TEST_SURREAL_USER, password: process.env.TEST_SURREAL_PASS, authLevel: 'root' };
  const scope = randomUUID(); const at = '2026-12-08T12:00:00Z';
  let store = await SurrealFoodTracker.connect(config);
  const input = { eventId: randomUUID(), source: { imageRef: 'fixture:meal' }, receivedAt: at, assessment: { items: [{ name: 'salmon' }] } };
  try {
    await store.saveImage(scope, 'fixture-image', {mime:'image/jpeg',bytes:Buffer.from('fixture')});
    const meal = await store.propose(scope, input);
    assert.equal((await store.propose(scope, input)).id, meal.id);
    await store.correct(scope, meal.id, { items: [{ name: 'chicken' }], at, correctionId:'message-correction' });
    await store.correct(scope, meal.id, { items: [{ name: 'chicken' }], at, correctionId:'message-correction' });
    await assert.rejects(store.get('other-user', meal.id), /not found/);
    await assert.rejects(store.correct('other-user', meal.id, { items: [], at }), /not found/);
    await store.close(); store = await SurrealFoodTracker.connect(config);
    const recalled = await store.get(scope, meal.id);
    assert.equal(recalled.assessment.items[0].name, 'salmon');
    assert.equal(recalled.currentItems[0].name, 'chicken');
    assert.equal(recalled.corrections[0].previousItems[0].name, 'salmon');
    assert.equal((await store.list(scope)).length, 1);
    const changes = await Promise.allSettled([
      store.correct(scope, meal.id, { items: [{ name: 'rice' }], at }),
      store.correct(scope, meal.id, { items: [{ name: 'beans' }], at }),
    ]);
    const after = await store.get(scope, meal.id);
    assert.equal(after.corrections.length, 1 + changes.filter(x => x.status === 'fulfilled').length);
    assert.ok(changes.some(x => x.status === 'fulfilled'));
  } finally { await store.close(); }
});
