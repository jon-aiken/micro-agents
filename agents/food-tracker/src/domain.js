import { randomUUID } from 'node:crypto';

// Synthetic-only store. All scopes are supplied by trusted callers, never the model.
export class FoodTracker {
  #meals = new Map();
  #events = new Map();

  propose(scope, { eventId, source, assessment, receivedAt, occurredAt = null }) {
    requireText(scope, 'scope'); requireText(eventId, 'eventId');
    requireText(source?.imageRef, 'source image reference');
    requireDate(receivedAt, 'receivedAt');
    if (occurredAt !== null) requireDate(occurredAt, 'occurredAt');
    const dedupeKey = JSON.stringify([scope, eventId]);
    const existing = this.#events.get(dedupeKey);
    if (existing) return structuredClone(this.#meals.get(existing));
    const items = validateItems(assessment?.items);
    const meal = { id: randomUUID(), owner: scope, eventId, source: structuredClone(source), receivedAt, occurredAt,
      assessment: { items, model: assessment.model ?? null, notes: assessment.notes ?? null },
      currentItems: structuredClone(items), status: 'proposed', corrections: [] };
    this.#meals.set(meal.id, meal); this.#events.set(dedupeKey, meal.id);
    return structuredClone(meal);
  }

  correct(scope, id, { items, at }) {
    const meal = this.#owned(scope, id); requireDate(at, 'at');
    const replacement = validateItems(items);
    meal.corrections.push({ at, previousItems: structuredClone(meal.currentItems), items: structuredClone(replacement) });
    meal.currentItems = replacement; meal.status = 'corrected';
    return structuredClone(meal);
  }

  confirm(scope, id) {
    const meal = this.#owned(scope, id); meal.status = 'confirmed'; return structuredClone(meal);
  }

  get(scope, id) { return structuredClone(this.#owned(scope, id)); }
  list(scope) { requireText(scope, 'scope'); return [...this.#meals.values()].filter(m => m.owner === scope).map(m => structuredClone(m)); }
  #owned(scope, id) {
    requireText(scope, 'scope');
    const meal = this.#meals.get(id);
    if (!meal || meal.owner !== scope) throw new Error('Meal not found');
    return meal;
  }
}

export function requireText(value, name) { if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required`); }
export function requireDate(value, name) { if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error(`${name} must be a timestamp`); }
export function validateItems(items) {
  if (!Array.isArray(items)) throw new Error('items must be an array');
  return items.map(item => {
    requireText(item?.name, 'item name');
    const calories = item.calories ?? null;
    if (calories !== null && (!Number.isFinite(calories.min) || !Number.isFinite(calories.max) || calories.min < 0 || calories.max < calories.min)) throw new Error('invalid calorie range');
    return { name: item.name.trim(), quantity: item.quantity ?? null, calories: calories && { min: calories.min, max: calories.max }, assumptions: item.assumptions ?? null };
  });
}
