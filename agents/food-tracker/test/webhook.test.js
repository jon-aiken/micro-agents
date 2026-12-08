import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {Webhook} from 'standardwebhooks';
import {makeHandler} from '../src/webhook-server.js';
const verifier=new Webhook('whsec_'+Buffer.from('synthetic-test-secret-1234567890').toString('base64'));
const data={id:'pho_evt_test',type:'message.received',data:{projectId:'project',object:{id:'pho_msg_test',platform:'whatsapp',sentBy:{kind:'human',id:'pho_usr_sender'},receivedBy:{id:'pho_usr_agent'},space:{id:'pho_spc_test',kind:'direct'},content:{type:'text',text:'hello'}}}};
async function call(event,{valid=true,accept=async()=>{}}={}){
 const raw=JSON.stringify(event),now=new Date(),id=event.id;
 const req=Readable.from([Buffer.from(raw)]);req.method='POST';req.url='/webhooks/photon';req.headers={'webhook-id':id,'webhook-timestamp':String(Math.floor(now.getTime()/1000)),'webhook-signature':valid?verifier.sign(id,now,raw):'v1,invalid'};
 let status;const res={writeHead(s){status=s},end(){}};
 await makeHandler({verifier,accept,projectId:'project',senderId:'pho_usr_sender'})(req,res);return status;
}
test('signed delivery is acknowledged only after durable acceptance',async()=>{let called=false;assert.equal(await call(data,{accept:async()=>{called=true}}),204);assert.equal(called,true);assert.equal(await call(data,{accept:async()=>{throw Error('db down')}}),500)});
test('invalid signature and wrong project are rejected',async()=>{assert.equal(await call(data,{valid:false}),401);assert.equal(await call({...data,data:{...data.data,projectId:'other'}}),400)});
