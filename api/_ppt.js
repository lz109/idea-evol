import pptxgen from 'pptxgenjs';
import JSZip from 'jszip';
import {generate} from './_classroom-ai.js';
export const MAX_PPT_BYTES = 10 * 1024 * 1024;
export async function validatePptx(data) {
  if (!data.length || data.length > MAX_PPT_BYTES) throw new Error('请上传不超过10MB的PPTX文件');
  const zip = await JSZip.loadAsync(data);
  const files = Object.values(zip.files);
  if (files.length > 3000 || files.reduce((n,f)=>n+(f._data?.uncompressedSize||0),0)>80*1024*1024) throw new Error('PPTX内容过大');
  if (!zip.file('[Content_Types].xml') || !zip.file('ppt/presentation.xml') || files.some(f => !f.dir && /vbaProject|embeddings\//i.test(f.name))) throw new Error('请上传标准PPTX文件（不含宏或嵌入程序）');
  const types = await zip.file('[Content_Types].xml').async('string');
  if (!types.includes('presentationml.presentation.main+xml')) throw new Error('不是标准PPTX演示文稿');
  return files.filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f.name)).length;
}
export function validateOutline(v) {
  if (!Array.isArray(v.slides) || v.slides.length !== 10) throw new Error('invalid_outline');
  for (const slide of v.slides) {
    if (typeof slide.title !== 'string' || !slide.title.trim() || slide.title.length>40 || !Array.isArray(slide.bullets) || slide.bullets.length<1 || slide.bullets.length>4 || slide.bullets.some(b=>typeof b!=='string'||!b.trim()||b.length>100)) throw new Error('invalid_outline');
  }
}
export async function renderPptx(outline) {
  validateOutline(outline);
  const ppt = new pptxgen();
  ppt.layout='LAYOUT_WIDE'; ppt.author='Idea Workshop'; ppt.subject='学生商业提案草稿'; ppt.title='商业提案'; ppt.lang='zh-CN';
  for (const [i,item] of outline.slides.entries()) {
    const slide=ppt.addSlide(); slide.background={color:'F6F7F2'};
    slide.addText(item.title,{x:0.7,y:0.6,w:11.9,h:0.8,fontFace:'Microsoft YaHei',fontSize:28,bold:true,color:'204E43',breakLine:false,fit:'shrink'});
    item.bullets.forEach((b,j)=>slide.addText(b,{x:0.9,y:1.8+j*1.05,w:11.4,h:0.9,fontFace:'Microsoft YaHei',fontSize:20,color:'263B35',breakLine:false,fit:'shrink'}));
    slide.addText(`草稿 · 请核对事实及待验证内容                 ${i+1} / 10`,{x:0.8,y:7,w:11.7,h:0.25,fontSize:10,color:'657A72'});
  }
  return Buffer.from(await ppt.write({outputType:'nodebuffer'}));
}
export async function createOutline(history, config) {
  const result=await generate('用简体中文将学生已提交V1及自由对话整理为10页可编辑商业提案草稿。只依据学生提供的信息，缺失内容写“待补充/待验证”，不要编造市场数据、客户、访谈、来源、收入或验证结果。不要使用组别信息。输出JSON {slides:[{title:string,bullets:[string]}]}，恰好10页，每页标题不超过40字，1到4个要点，每个不超过100字。可以覆盖概念、用户、问题、方案、使用流程、价值、替代方式、实施、验证、总结，但缺失信息必须标记。',history,validateOutline,config,true,'deck',4000);
  return {outline:result.value,attempts:result.attempts};
}

export async function createDeck(history, config, outline) {
  const result = outline ? {outline, attempts:[]} : await createOutline(history, config);
  return {data:await renderPptx(result.outline), attempts:result.attempts};
}
