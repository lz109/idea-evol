import {randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createAppServer} from '../scripts/server.js';
import {databasePool,closeDatabase} from '../api/_database.js';
import {sha256} from '../api/_lib.js';
import {validatePptx} from '../api/_ppt.js';
const u=new URL(process.env.DATABASE_URL);assert.ok(['localhost','127.0.0.1'].includes(u.hostname)&&u.pathname.startsWith('/idea_evol_hk_test'));
process.env.AI_MODE='mock';process.env.MOCK_AI_LATENCY_MS='0';process.env.MOCK_AI_FAIL_RATE='0';process.env.ADMIN_EXPORT_TOKEN='test-admin';process.env.CLASSROOM_SESSION_ID='test-new-'+Date.now();
const server=createAppServer().listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`,db=databasePool();
const tokens=[];
async function call(token,body,path='/api/classroom',status=200){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
async function setClock(token,closing,end){await db.query(`UPDATE classroom.participants SET state=jsonb_set(state,'{intervention}', $2::jsonb) WHERE token_hash=$1`,[sha256(token),JSON.stringify({startedAt:new Date(Date.now()-720000).toISOString(),closingAt:new Date(closing).toISOString(),endsAt:new Date(end).toISOString()})]);}
try{
 for(const entry of ['solution','formulation']){
  const token=randomBytes(32).toString('base64url');tokens.push(token);const act=(action,extra={},status=200)=>call(token,{id:randomUUID(),action,...extra},'/api/classroom',status);
  await call(token,{action:'join',entry,name:'not-an-email'},'/api/classroom',400);
  await call(token,{action:'join',entry,name:'test@student.example.edu'});
  let s=await act('v0',{text:'楼宇收垃圾机器人'});assert.equal(s.stage,'intervention');assert.equal(s.askMode,true);const clock=s.intervention;
  s=await call(token);assert.deepEqual(s.intervention,clock);
  await act('begin-v1',{},409);
  s=await act('answer',{text:'先收集楼层垃圾',question:s.currentQuestion});assert.equal(s.messages.at(-1).interventionPhase,'oriented');
  await setClock(token,Date.now()-1,Date.now()+60000);s=await call(token);assert.equal(s.interventionPhase,'closing');
  s=await act('answer',{text:'服务楼宇住户',question:s.currentQuestion});assert.equal(s.messages.at(-1).interventionPhase,'closing');
  // A request crossing the deadline must not deliver its AI answer.
  await setClock(token,Date.now()-1,Date.now()+300);process.env.MOCK_AI_LATENCY_MS='600';
  s=await act('answer',{text:'最后一条',question:s.currentQuestion});process.env.MOCK_AI_LATENCY_MS='0';assert.equal(s.stage,'v1');
  await act('answer',{text:'超时消息',question:0},409);
  const n=s.versions.v0.text;s=await act('v1',{text:'用机器人为住户收集垃圾'});assert.equal(s.stage,'chat');assert.equal(s.versions.v0.text,n);assert.equal(s.messages.some(m=>m.phase==='v1-feedback'),false);
  await act('v1',{text:'改写'},409);s=await act('chat',{text:'帮我设计提案结构'});assert.match(s.messages.at(-1).content,/提案/);
  const beforeOutline=await call(token);
  const outlineRequest={action:'outline',id:randomUUID()};
  const outline=await call(token,outlineRequest,'/api/decks');assert.equal(outline.outline.slides.length,10);
  assert.deepEqual((await call(token,outlineRequest,'/api/decks')).outline,outline.outline);
  assert.deepEqual((await call(token,null,'/api/decks')).outline,outline.outline);
  assert.deepEqual((await call(token)).messages,beforeOutline.messages);
  const request={action:'generate',id:randomUUID()};const deck=await call(token,request,'/api/decks');assert.equal((await call(token,request,'/api/decks')).id,deck.id);
  const file=await fetch(base+'/api/decks?file='+deck.id,{headers:{Authorization:`Bearer ${token}`}});const data=Buffer.from(await file.arrayBuffer());assert.equal(await validatePptx(data),10);
  await call(randomBytes(32).toString('base64url'),null,'/api/decks?file='+deck.id,404);
  await call(token,{action:'submit',id:randomUUID(),filename:'bad.pptx',data:Buffer.from('not ppt').toString('base64')},'/api/decks',400);
  await act('begin-v2');await act('back-chat');await act('begin-v2');
  const submit={action:'submit',id:randomUUID(),filename:'final.pptx',data:data.toString('base64')};const final=await call(token,submit,'/api/decks');assert.equal((await call(token,submit,'/api/decks')).id,final.id);
  await call(token,{...submit,id:randomUUID()},'/api/decks',409);s=await call(token);assert.equal(s.stage,'complete');assert.equal(s.versions.v2.fileId,final.id);
 }
 const out=await call('test-admin',null,'/api/classroom?admin=1&export=research&practice=1');assert.ok(out.idea_versions.some(v=>v.version==='v2'&&v.fileId));
 for(const path of ['/solution','/formulation'])assert.equal((await fetch(base+path)).status,200);
 assert.equal((await fetch(base+'/tell')).status,404);
 console.log('PASS: both routes, timer boundaries/late reply, V1 immutable, common free chat, editable PPT, private download, first submission immutable, exports.');
}finally{await new Promise(r=>server.close(r));await closeDatabase();}
