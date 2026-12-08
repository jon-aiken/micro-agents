// A trusted caller supplies the scope derived from the allowed Photon sender.
export async function processMessage(message, { scope, store, model, channel }) {
  const image = message.attachmentId ? await channel.download(message.attachmentId) : null;
  const meals = await store.list(scope);
  const recent = meals.slice(-10);
  const result = await model({ text: message.text, image, meals: recent.map(m => ({ id: m.id, items: m.currentItems, status: m.status, receivedAt: m.receivedAt })) });
  const latest = recent.at(-1);
  if (image && result.action === 'propose' && result.items.length) {
    await store.saveImage(scope, message.attachmentId, image);
    await store.propose(scope, { eventId: message.id, source: { imageRef: message.attachmentId, text: message.text }, receivedAt: message.receivedAt, assessment: { items: result.items, model: 'openai', notes: result.notes } });
  } else if (!image && result.action === 'correct' && latest && result.items.length) {
    await store.correct(scope, latest.id, { items: result.items, at: message.receivedAt, correctionId: message.id });
  } else if (!image && result.action === 'confirm' && latest) {
    await store.confirm(scope, latest.id);
  }
  return result.answer;
}
