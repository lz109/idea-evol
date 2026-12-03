import test from 'node:test';
import assert from 'node:assert/strict';
import {systemPrompt, TELL_RULES, ASK_RULES, SHARED_RULES, FREE_RULES, interventionReply, freeReply} from '../api/_classroom-ai.js';
import {startIntervention,interventionPhase,freeHistory,localTestControlsEnabled} from '../api/_intervention.js';
import {initialState,publicState,participantEmail} from '../api/classroom.js';
import {renderPptx,validatePptx,validateOutline} from '../api/_ppt.js';
test('skip control requires explicit development flag and is always disabled in production',()=>{
 assert.equal(localTestControlsEnabled({}),false);
 assert.equal(localTestControlsEnabled({LOCAL_TEST_CONTROLS:'1'}),true);
 assert.equal(localTestControlsEnabled({NODE_ENV:'production',LOCAL_TEST_CONTROLS:'1'}),false);
});
test('server clock has exact 12/15 minute boundaries and does not reset',()=>{
 const s={};startIntervention(s,1000);startIntervention(s,9999);
 assert.equal(interventionPhase(s,720999),'oriented');assert.equal(interventionPhase(s,721000),'closing');assert.equal(interventionPhase(s,901000),'ended');
});
test('closing replaces both orientations; post-V1 history excludes experimental replies',()=>{
 for(const c of ['tell','ask']) {const p=systemPrompt(c,'closing');assert.ok(!p.includes(TELL_RULES));assert.ok(!p.includes(ASK_RULES));assert.ok(p.includes(SHARED_RULES));}
 assert.equal(systemPrompt('tell','closing'),systemPrompt('ask','closing'));
 const s={versions:{v1:{text:'最终独立想法'}},messages:[{role:'assistant',phase:'ask-reply',content:'旧干预'},{role:'user',phase:'chat',content:'帮我整理'}]};
 assert.deepEqual(freeHistory(s),[{role:'user',content:'我的已提交想法V1：\n最终独立想法'},{role:'user',content:'帮我整理'}]);
});
test('both groups have pre-V1 chat; independent writing hides diagnostics',()=>{
 for(const condition of ['tell','ask']){const s=initialState();s.stage='intervention';s.messages=[{role:'assistant',phase:'ask-reply',question:0,content:'问题'}];const row={condition,name:'Test'};assert.equal(publicState(row,s,{provider:'mock'}).askMode,true);s.stage='v1';s.diagnostic={secret:true};const p=publicState(row,s,{provider:'mock'});assert.equal(p.diagnostic,undefined);assert.deepEqual(p.messages,[]);}
});
test('API uses Chinese orientation then common free instructions',async()=>{
 const old=globalThis.fetch,key=process.env.DEEPSEEK_API_KEY;process.env.DEEPSEEK_API_KEY='test-not-sent';const requests=[];
 globalThis.fetch=async(_,o)=>{requests.push(JSON.parse(o.body));return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:'你已经说明了想法。这个方案会如何运行？'}}]})};};
 try{const h=[{role:'user',content:'A robot'}],c={provider:'deepseek',model:'test'};await interventionReply(h,'tell',c,'oriented');assert.ok(requests.at(-1).messages[0].content.includes(TELL_RULES));await interventionReply(h,'ask',c,'closing');assert.ok(!requests.at(-1).messages[0].content.includes(ASK_RULES));await freeReply(h,c);assert.ok(requests.at(-1).messages[0].content.includes(FREE_RULES));}finally{globalThis.fetch=old;if(key===undefined)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=key;}
});
test('10-slide editable PPT validates; rejects arbitrary files and malformed outlines',async()=>{
 const outline={slides:Array.from({length:10},(_,i)=>({title:'标题'+i,bullets:['待验证信息']}))};
 const data=await renderPptx(outline);assert.equal(await validatePptx(data),10);await assert.rejects(validatePptx(Buffer.from('not ppt')));assert.throws(()=>validateOutline({slides:[]}));
});

test('school email accepts university domains and rejects names or malformed addresses',()=>{
 assert.equal(participantEmail('  abc@student.hku.hk  '),'abc@student.hku.hk');
 assert.equal(participantEmail('abc@university.edu.cn'),'abc@university.edu.cn');
 for(const value of ['张三','abc@','a b@school.edu','a@school..edu','a@school.edu\nX',null]) assert.throws(()=>participantEmail(value));
});
