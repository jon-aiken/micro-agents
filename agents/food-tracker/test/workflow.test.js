import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FoodTracker } from '../src/domain.js';
import { extractMessage } from '../src/photon.js';
import { processMessage } from '../src/workflow.js';

const message = { id:'pho_msg_abc', spaceId:'pho_spc_abc', agentId:'pho_usr_agent', text:'lunch', attachmentId:'pho_att_abc', receivedAt:'2026-12-08T12:00:00Z' };
const food = name => [{name, quantity:null, calories:null, assumptions:null}];
test('image proposal and subsequent correction recall through bounded operations', async () => {
  const store = new FoodTracker(); let imageSaved = false;
  store.memories = async () => [];
  store.saveImage = async () => { imageSaved = true; };
  const channel = { download: async () => ({ mime:'image/jpeg', bytes:Buffer.from('fixture') }) };
  const model = async ({image,meals}) => image ? {action:'propose',items:food('salmon'),answer:'Is this salmon?',notes:null} : {action:'correct',items:food('chicken'),answer:`Changed ${meals[0].items[0].name} to chicken.`,notes:null};
  assert.equal(await processMessage(message,{scope:'alice',store,model,channel}),'Is this salmon?');
  assert.equal(imageSaved,true);
  await processMessage({...message,id:'pho_msg_def',attachmentId:null,text:'That was chicken'}, {scope:'alice',store,model,channel});
  const meal = store.list('alice')[0];
  assert.equal(meal.assessment.items[0].name,'salmon'); assert.equal(meal.currentItems[0].name,'chicken');
});
test('rejects non-allowlisted senders and other projects', () => {
  const event = {type:'message.received',data:{projectId:'food',object:{ id:message.id,platform:'whatsapp',sentBy:{kind:'human',id:'pho_usr_alice'},receivedBy:{id:message.agentId},space:{id:message.spaceId,kind:'direct'},content:{type:'attachment',attachmentId:message.attachmentId}}}};
  assert.equal(extractMessage(event,'food','pho_usr_alice').attachmentId,message.attachmentId);
  assert.equal(extractMessage(event,'other','pho_usr_alice'),null);
  assert.equal(extractMessage(event,'food','pho_usr_bob'),null);
});

test('explicit memories are saved, recalled and forgotten without invoking the model', async () => {
  let record = null; let called = false;
  const store = {remember:async (_scope,kind,value) => {record={kind,value,source:'user'}}, memories:async () => record ? [record] : [], forget:async () => {record=null}};
  const model = async () => {called=true; throw Error('model should not be called');};
  const deps = {scope:'alice',store,model,channel:{}};
  const text = value => ({...message,attachmentId:null,text:value});
  assert.match(await processMessage(text('remember goal: eat more vegetables'),deps),/remember your goal/);
  assert.match(await processMessage(text('what do you remember?'),deps),/eat more vegetables/);
  assert.match(await processMessage(text('forget goal'),deps),/removed/);
  assert.match(await processMessage(text('what do you remember?'),deps),/not asked/);
  assert.equal(called,false);
});

test('WhatsApp send uses a plain space message and stable idempotency key', async () => {
  const {photonClient} = await import('../src/photon.js');
  let request;
  const client = photonClient({projectId:'project',apiKey:'fixture',fetchImpl:async (url,options) => {request={url,...options};return {ok:true,json:async()=>({status:'accepted'})}}});
  await client.send(message,'Hello');
  const body=JSON.parse(request.body);
  assert.equal(body.spaceId,message.spaceId);
  assert.equal(body.parentMessageId,undefined);
  assert.equal(request.headers['idempotency-key'],`food-reply-v2-${message.id}`);
});

test('wake-up acknowledges readiness without inventing or saving a meal', async () => {
  const result=await processMessage({...message,attachmentId:null,text:'wake up'},{scope:'alice',store:{},model:async()=>{throw Error('must not call model')},channel:{}});
  assert.match(result,/awake and ready/i);
});
