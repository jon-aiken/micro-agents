import http from 'node:http';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import { RecordId } from 'surrealdb';
import { Webhook } from 'standardwebhooks';
import { SurrealFoodTracker } from './surreal-store.js';
import { createFoodModel } from './food-agent.js';
import { extractMessage, photonClient } from './photon.js';
import { processMessage } from './workflow.js';

export function makeHandler({ verifier, accept, projectId, senderId }) {
  return async (req, res) => {
    if (req.method === 'GET' && req.url === '/health') { res.writeHead(200); res.end('ok'); return; }
    if (req.method !== 'POST' || req.url !== '/webhooks/photon') { res.writeHead(404); res.end(); return; }
    try {
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 1024 * 1024) { res.writeHead(413); res.end(); return; } chunks.push(chunk); }
      const headers = {'webhook-id':req.headers['webhook-id'], 'webhook-timestamp':req.headers['webhook-timestamp'], 'webhook-signature':req.headers['webhook-signature']};
      let event; try { event = verifier.verify(Buffer.concat(chunks).toString('utf8'), headers); } catch { res.writeHead(401); res.end(); return; }
      if (!event?.id || event.id !== headers['webhook-id'] || event.data?.projectId !== projectId) { res.writeHead(400); res.end(); return; }
      const message = extractMessage(event, projectId, senderId);
      if (message) await accept(event.id, message);
      res.writeHead(204); res.end();
    } catch (error) { console.error('Webhook acceptance failed:', error.message); res.writeHead(500); res.end(); }
  };
}

export async function startServer(env=process.env) {
  for (const key of ['PHOTON_PROJECT_ID','PHOTON_API_KEY','PHOTON_DEMO_SENDER_ID','PHOTON_WEBHOOK_SECRET','OPENAI_API_KEY','SURREAL_URL','SURREAL_NAMESPACE','SURREAL_DATABASE','SURREAL_USER','SURREAL_PASS']) if (!env[key]) throw Error(`Missing ${key}`);
  const store = await SurrealFoodTracker.connect({url:env.SURREAL_URL,namespace:env.SURREAL_NAMESPACE,database:env.SURREAL_DATABASE,username:env.SURREAL_USER,password:env.SURREAL_PASS});
  await store.db.query('DEFINE TABLE IF NOT EXISTS webhook_job SCHEMALESS;');
  const channel=photonClient({projectId:env.PHOTON_PROJECT_ID,apiKey:env.PHOTON_API_KEY});
  const model=createFoodModel({apiKey:env.OPENAI_API_KEY,model:env.OPENAI_MODEL||'gpt-4.1-mini'});
  let working=false;
  async function drain() {
    if (working) return; working=true;
    try {
      const [jobs]=await store.db.query('SELECT * FROM webhook_job WHERE status = "pending" ORDER BY createdAt LIMIT 20');
      for(const job of jobs) {
        try {
          const message=job.message, outId=new RecordId('channel_outbox',message.id);
          let out=await store.db.select(outId);
          if(!out) {
            const text=await processMessage(message,{scope:env.PHOTON_DEMO_SENDER_ID,store,model,channel});
            if(typeof text!=='string'||!text.trim()) throw Error('Empty model reply');
            try { out=await store.db.create(outId).content({text,messageId:message.id}); }
            catch(error) { out=await store.db.select(outId); if(!out) throw error; }
          }
          await channel.send(message,out.text);
          await store.db.query('UPDATE $id SET status = "done" WHERE status = "pending"', {id:job.id});
        } catch(error) { console.error('Webhook job pending:',error.message); break; }
      }
    } catch(error) { console.error('Webhook queue error:',error.message); } finally {working=false;}
  }
  const handler=makeHandler({verifier:new Webhook(env.PHOTON_WEBHOOK_SECRET),projectId:env.PHOTON_PROJECT_ID,senderId:env.PHOTON_DEMO_SENDER_ID,accept:async (eventId,message)=>{
    const id=new RecordId('webhook_job',eventId);
    try {await store.db.create(id).content({status:'pending',message,createdAt:new Date().toISOString()});}
    catch(error) {if(!await store.db.select(id)) throw error;}
    setImmediate(drain);
  }});
  const server=http.createServer(handler);server.listen(Number(env.PORT||3000),'0.0.0.0',()=>console.log('Food tracker webhook listening'));
  const timer=setInterval(drain,15000); timer.unref(); setImmediate(drain);
  return {server,store};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) startServer().catch(e=>{console.error(e.message);process.exit(1)});
