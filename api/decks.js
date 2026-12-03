import {randomUUID,createHash} from 'node:crypto';
import {databasePool} from './_database.js';
import {json,validateOrigin,requireAdmin,sha256,handleError} from './_lib.js';
import {PROMPT_VERSION} from './_classroom-ai.js';
import {freeHistory} from './_intervention.js';
import {createDeck,createOutline,validatePptx,MAX_PPT_BYTES} from './_ppt.js';
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const metadata=r=>({id:r.id,kind:r.kind,filename:r.filename,sha256:r.sha256,at:r.created_at});
export default async function handler(req,res) {
 let client,hash,locked=false;
 try {
  validateOrigin(req);
  const db=databasePool();
  const token=String(req.headers.authorization||'').replace(/^Bearer /,'');
  const isAdmin=req.query.admin==='1';
  if(isAdmin) requireAdmin(req);
  else {if(!/^[A-Za-z0-9_-]{43}$/.test(token)) fail('Invalid access',401); hash=sha256(token);}
  if(req.method==='GET') {
    if(req.query.file) {
      if(!/^[a-f0-9-]{36}$/.test(req.query.file)) fail('Invalid file');
      const r=(await db.query('SELECT * FROM classroom.decks WHERE id=$1'+(isAdmin?'':' AND token_hash=$2'),isAdmin?[req.query.file]:[req.query.file,hash])).rows[0];
      if(!r) fail('File not found',404);
      res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.presentationml.presentation');
      res.setHeader('Content-Disposition',`attachment; filename="${r.kind}-${r.id}.pptx"`);
      res.end(r.data); return;
    }
    if(isAdmin) {json(res,200,{files:(await db.query('SELECT d.id,d.kind,d.filename,d.sha256,d.created_at,p.code,p.session_id FROM classroom.decks d JOIN classroom.participants p USING(token_hash) ORDER BY d.created_at DESC')).rows});return;}
    const saved=(await db.query('SELECT state FROM classroom.participants WHERE token_hash=$1',[hash])).rows[0];
    json(res,200,{outline:saved?.state?.pptOutline?.outline || null,files:(await db.query('SELECT id,kind,filename,sha256,created_at FROM classroom.decks WHERE token_hash=$1 ORDER BY created_at DESC',[hash])).rows.map(metadata)});return;
  }
  if(req.method!=='POST'||isAdmin) fail('Method not allowed',405);
  const b=req.body||{};
  if(!/^[a-zA-Z0-9_-]{8,100}$/.test(b.id||'')) fail('Request ID required');
  client=await db.connect();
  locked=(await client.query('SELECT pg_try_advisory_lock(hashtextextended($1,0)) ok',[hash])).rows[0].ok;
  if(!locked) fail('另一个请求正在处理，请稍后重试',409);
  const row=(await client.query('SELECT p.*,s.config FROM classroom.participants p JOIN classroom.sessions s ON s.id=p.session_id WHERE token_hash=$1',[hash])).rows[0];
  if(!row) fail('Invalid access',401);
  const previous=(await client.query('SELECT id,kind,filename,sha256,created_at FROM classroom.decks WHERE token_hash=$1 AND request_id=$2',[hash,b.id])).rows[0];
  if(previous) {json(res,200,metadata(previous));return;}
  if(row.config.promptVersion!==PROMPT_VERSION||row.session_id!==process.env.CLASSROOM_SESSION_ID) fail('课次已变更',409);
  const s=row.state;
  if(!['chat','v2'].includes(s.stage)||!s.versions.v1||s.versions.v2) fail('此阶段不能生成或提交PPT',409);
  if(s.pending) fail('请先完成待重试的聊天回复',409);
  const save=()=>client.query('UPDATE classroom.participants SET state=$2 WHERE token_hash=$1',[hash,s]);
  if(b.action==='outline') {
    if(s.pptOutline?.requestId===b.id) {json(res,200,{outline:s.pptOutline.outline});return;}
    if((s.outlineAttempts||0)>=10) fail('本课次最多生成10次大纲',429);
    s.outlineAttempts=(s.outlineAttempts||0)+1;await save();
    try {
      const result=await createOutline(freeHistory(s),row.config);
      s.attempts.push(...result.attempts);
      s.pptOutline={outline:result.outline,requestId:b.id,at:new Date().toISOString()};
      s.events.push({type:'ppt_outline_generated',stage:s.stage,receivedAt:s.pptOutline.at});
      await save();json(res,200,{outline:result.outline});return;
    } catch(e){s.attempts.push(...(e.attempts||[]));await save();fail('大纲生成失败，请稍后重试',503);}
  }
  let data,kind,filename;
  if(b.action==='generate') {
    if((s.deckAttempts||0)>=10) fail('本课次最多生成10次草稿',429);
    s.deckAttempts=(s.deckAttempts||0)+1; await save();
    try {const result=await createDeck(freeHistory(s),row.config,s.pptOutline?.outline);data=result.data;s.attempts.push(...result.attempts);}
    catch(e){s.attempts.push(...(e.attempts||[]));await save();fail('PPT生成失败，请稍后重试',503);}
    kind='draft';filename='提案草稿.pptx';
  } else if(b.action==='submit') {
    if(typeof b.data!=='string'||b.data.length>Math.ceil(MAX_PPT_BYTES/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(b.data)) fail('文件过大或格式无效');
    data=Buffer.from(b.data,'base64');
    try{await validatePptx(data);}catch(e){fail(e.message);}
    kind='final';filename=String(b.filename||'提案.pptx').replace(/[\x00-\x1f/\\]/g,'_').slice(0,150);
    if(!/\.pptx$/i.test(filename)) fail('仅支持.pptx文件');
  } else fail('Unknown action');
  const id=randomUUID(),digest=createHash('sha256').update(data).digest('hex');
  await client.query('BEGIN');
  try {
    const r=(await client.query('INSERT INTO classroom.decks(id,token_hash,request_id,kind,filename,sha256,data) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,kind,filename,sha256,created_at',[id,hash,b.id,kind,filename,digest,data])).rows[0];
    if(kind==='final') {s.versions.v2={fileId:id,filename,sha256:digest,at:r.created_at,kind:'pptx'};s.stage='complete';s.entered.complete=new Date().toISOString();}
    s.events.push({type:kind==='final'?'v2_submitted':'ppt_draft_generated',stage:s.stage,receivedAt:new Date().toISOString(),fileId:id});
    await save();await client.query('COMMIT');json(res,200,metadata(r));
  } catch(e){await client.query('ROLLBACK');throw e;}
 }catch(e){handleError(res,e);}finally{if(client){try{if(locked)await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[hash]);}finally{client.release();}}}
}
