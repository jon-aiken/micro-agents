import { createHash } from 'node:crypto';
import { RecordId, Surreal } from 'surrealdb';
import { requireText, requireDate, validateItems } from './domain.js';

// This service runs in a trusted backend. Scope must come from authenticated context.
export class SurrealFoodTracker {
  constructor(db) { this.db = db; }
  static async connect({ url, namespace, database, username, password, authLevel = 'database' }) {
    for (const [key, value] of Object.entries({ url, namespace, database, username, password })) requireText(value, key);
    const db = new Surreal();
    await db.connect(url); await db.use({ namespace, database });
    await db.signin(authLevel === 'root' ? { username, password } : { namespace, database, username, password });
    return new SurrealFoodTracker(db);
  }
  async close() { await this.db.close(); }
  async propose(scope, { eventId, source, assessment, receivedAt, occurredAt = null }) {
    requireText(scope, 'scope'); requireText(eventId, 'eventId'); requireText(source?.imageRef, 'source image reference');
    requireDate(receivedAt, 'receivedAt'); if (occurredAt !== null) requireDate(occurredAt, 'occurredAt');
    const items = validateItems(assessment?.items);
    const key = createHash('sha256').update(JSON.stringify([scope, eventId])).digest('hex');
    const id = new RecordId('food_event', key);
    const data = { owner: scope, eventId, source, receivedAt, occurredAt, assessment: { items, model: assessment.model ?? null, notes: assessment.notes ?? null }, currentItems: items, status: 'proposed', corrections: [], revision: 0 };
    try { return this.#normalize(await this.db.create(id).content(data)); }
    catch (error) {
      // Only treat a matching existing event as a retry; do not hide other database errors.
      const existing = await this.db.select(id).catch(() => null);
      if (existing && existing.owner === scope && existing.eventId === eventId) return this.#normalize(existing);
      throw error;
    }
  }
  async get(scope, id) {
    requireText(scope, 'scope'); requireText(id, 'id');
    const [rows] = await this.db.query('SELECT * FROM food_event WHERE id = $id AND owner = $owner', { id: new RecordId('food_event', id), owner: scope });
    if (!rows.length) throw new Error('Meal not found');
    return this.#normalize(rows[0]);
  }
  async list(scope) {
    requireText(scope, 'scope');
    const [rows] = await this.db.query('SELECT * FROM food_event WHERE owner = $owner ORDER BY receivedAt', { owner: scope });
    return rows.map(row => this.#normalize(row));
  }
  async correct(scope, id, { items, at, correctionId = null }) {
    requireDate(at, 'at'); const replacement = validateItems(items);
    for (let attempt = 0; attempt < 5; attempt++) {
      const meal = await this.get(scope, id);
      if (correctionId && meal.corrections.some(c => c.correctionId === correctionId)) return meal;
      const correction = { at, correctionId, previousItems: meal.currentItems, items: replacement };
      const [rows] = await this.db.query('UPDATE $id SET currentItems = $items, corrections += [$correction], status = "corrected", revision += 1 WHERE owner = $owner AND revision = $revision RETURN AFTER', { id: new RecordId('food_event', id), owner: scope, revision: meal.revision, items: replacement, correction });
      if (rows.length) return this.#normalize(rows[0]);
    }
    throw new Error('Meal changed concurrently; retry correction');
  }
  async remember(scope, kind, value) {
    requireText(scope, 'scope'); requireText(value, 'memory');
    if (!['goal', 'preference', 'allergy'].includes(kind) || value.length > 500) throw new Error('Invalid memory');
    const key = createHash('sha256').update(JSON.stringify([scope, kind])).digest('hex');
    await this.db.upsert(new RecordId('user_memory', key)).content({owner: scope, kind, value: value.trim(), source: 'user', updatedAt: new Date().toISOString()});
  }
  async memories(scope) {
    requireText(scope, 'scope');
    const [rows] = await this.db.query('SELECT kind, value, source FROM user_memory WHERE owner = $owner', {owner: scope});
    return rows;
  }
  async forget(scope, kind) {
    requireText(scope, 'scope');
    if (!['goal', 'preference', 'allergy'].includes(kind)) throw new Error('Invalid memory kind');
    const key = createHash('sha256').update(JSON.stringify([scope, kind])).digest('hex');
    await this.db.query('DELETE $id WHERE owner = $owner', {id: new RecordId('user_memory', key), owner: scope});
  }
  async saveImage(scope, attachmentId, image) {
    requireText(scope, 'scope'); requireText(attachmentId, 'attachmentId');
    if (!Buffer.isBuffer(image?.bytes) || image.bytes.length > 8_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(image.mime)) throw new Error('Invalid image');
    const key = createHash('sha256').update(JSON.stringify([scope, attachmentId])).digest('hex');
    const id = new RecordId('food_image', key);
    try { await this.db.create(id).content({ owner: scope, attachmentId, mime: image.mime, base64: image.bytes.toString('base64') }); }
    catch (error) {
      const existing = await this.db.select(id).catch(() => null);
      if (!existing || existing.owner !== scope || existing.attachmentId !== attachmentId) throw error;
    }
  }
  async confirm(scope, id) {
    requireText(scope, 'scope'); requireText(id, 'id');
    const [rows] = await this.db.query('UPDATE $id SET status = "confirmed", revision += 1 WHERE owner = $owner RETURN AFTER', { id: new RecordId('food_event', id), owner: scope });
    if (!rows.length) throw new Error('Meal not found');
    return this.#normalize(rows[0]);
  }
  #normalize(row) { return { ...row, id: row.id.id }; }
}
