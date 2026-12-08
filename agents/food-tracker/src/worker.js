import { io } from 'socket.io-client';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { RecordId } from 'surrealdb';
import { SurrealFoodTracker } from './surreal-store.js';
import { createFoodModel } from './food-agent.js';
import { extractMessage, photonClient } from './photon.js';
import { processMessage } from './workflow.js';

// One worker per project. Never enable multiple workers without a lease.
export async function startWorker(env = process.env) {
  const required = ['PHOTON_PROJECT_ID','PHOTON_API_KEY','PHOTON_DEMO_SENDER_ID','OPENAI_API_KEY','SURREAL_URL','SURREAL_NAMESPACE','SURREAL_DATABASE','SURREAL_USER','SURREAL_PASS'];
  for (const key of required) if (!env[key]) throw new Error(`Missing ${key}`);
  const store = await SurrealFoodTracker.connect({ url:env.SURREAL_URL, namespace:env.SURREAL_NAMESPACE, database:env.SURREAL_DATABASE, username:env.SURREAL_USER, password:env.SURREAL_PASS });
  const channel = photonClient({ projectId:env.PHOTON_PROJECT_ID, apiKey:env.PHOTON_API_KEY });
  const model = createFoodModel({ apiKey:env.OPENAI_API_KEY, model:env.OPENAI_MODEL || 'gpt-4.1-mini' });
  const cursorId = new RecordId('channel_cursor', env.PHOTON_PROJECT_ID);
  let cursor = (await store.db.select(cursorId))?.seq ?? 0;
  let epoch = 0, queue = Promise.resolve(), stopped = false;
  const socket = io('https://api.photon.codes', { path:`/v1/projects/${env.PHOTON_PROJECT_ID}/events/ws`, addTrailingSlash:false, transports:['websocket'], extraHeaders:{Authorization:`Bearer ${env.PHOTON_API_KEY}`}, autoConnect:false });
  socket.on('connect', () => socket.emit('subscribe', {startSeq:cursor,apiVersion:'2026-07-01'}, result => {
    if (!result.ok) { console.error('Photon subscription rejected:', result.error?.code); process.exit(1); }
    if (cursor === 0 && result.startSeq > 0) {
      cursor = result.startSeq;
      queue = queue.then(() => store.db.upsert(cursorId).content({ seq: cursor })).catch(error => { console.error('Cursor initialisation failed:', error.message); process.exit(1); });
    }
    console.log('Food tracker is listening for the configured sender.');
  }));
  socket.on('disconnect', () => { epoch++; });
  socket.on('delivery', (event, {seq}) => {
    const generation = epoch;
    queue = queue.then(async () => {
      if (stopped || generation !== epoch || seq <= cursor) return;
      const message = extractMessage(event, env.PHOTON_PROJECT_ID, env.PHOTON_DEMO_SENDER_ID);
      if (message) {
        const outboxId = new RecordId('channel_outbox', message.id);
        let outbox = await store.db.select(outboxId);
        if (!outbox) {
          const text = await processMessage(message, { scope:env.PHOTON_DEMO_SENDER_ID, store, model, channel });
          if (typeof text !== 'string' || !text.trim()) throw new Error('Empty model reply');
          outbox = await store.db.create(outboxId).content({ text, messageId:message.id });
        }
        await channel.send(message, outbox.text);
      }
      await store.db.upsert(cursorId).content({ seq }); cursor = seq;
    }).catch(error => { stopped = true; console.error('Processing stopped; cursor preserved:', error.message); socket.disconnect(); process.exit(1); });
  });
  socket.on('connect_error', error => console.error('Photon connection failed:', error.message));
  socket.connect();
  return { socket, store };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) startWorker().catch(error => { console.error(error.message); process.exitCode=1; });
