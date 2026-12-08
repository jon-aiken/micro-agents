// A trusted caller supplies the scope derived from the allowed Photon sender.
export async function processMessage(message, { scope, store, model, channel }) {
  const text = message.text.trim();
  if (!message.attachmentId && /^wake[ -]?up[.! ]*$/i.test(text)) return 'I’m awake and ready. Send me a photo of your food or ask about your logged meals.';
  const save = /^remember (goal|preference|allergy):\s*(.+)$/is.exec(text);
  if (save && !message.attachmentId) {
    await store.remember(scope, save[1].toLowerCase(), save[2]);
    return `I’ll remember your ${save[1].toLowerCase()}: ${save[2]}. You can replace it by sending another remember command, or remove it with “forget ${save[1].toLowerCase()}”.`;
  }
  const forget = /^forget (goal|preference|allergy)\s*$/i.exec(text);
  if (forget && !message.attachmentId) { await store.forget(scope, forget[1].toLowerCase()); return `I’ve removed your saved ${forget[1].toLowerCase()}.`; }
  const memories = await store.memories(scope);
  if (/^what do you remember\??$/i.test(text) && !message.attachmentId) return memories.length ? `You asked me to remember: ${memories.map(m => `${m.kind}: ${m.value}`).join('; ')}.` : 'You have not asked me to remember any goals, preferences or allergies yet.';
  const image = message.attachmentId ? await channel.download(message.attachmentId) : null;
  const meals = await store.list(scope);
  const recent = meals.slice(-10);
  const result = await model({ text: message.text, image, memories, meals: recent.map(m => ({ id: m.id, items: m.currentItems, status: m.status, receivedAt: m.receivedAt })) });
  const latest = recent.at(-1);
  if (!image && result.action === 'propose') return 'I can log a meal from a photo. Please send one, or ask about a meal you have already logged.';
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
