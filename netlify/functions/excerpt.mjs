import { notion, sourceId, eligible, cleanId, json, propertyDescription } from '../../lib/notion.mjs';
const supportedTypes=new Set(['paragraph','quote','callout','heading_1','heading_2','heading_3','bulleted_list_item','numbered_list_item','toggle']);
const blockText=block=>(block[block.type]?.rich_text||[]).map(part=>part.plain_text??part.text?.content??'').join('').trim();
async function readBody(id){
 const queue=[{id,depth:0}],parts=[];let requests=0;
 while(queue.length&&parts.join(' ').length<700&&requests<8){
  const item=queue.shift();requests++;let cursor;
  do{
   const qp=new URLSearchParams({page_size:'100'});
   if(cursor)qp.set('start_cursor',cursor);
   const data=await notion('blocks/'+item.id+'/children?'+qp);
   for(const block of data.results||[]){
    if(supportedTypes.has(block.type)){const str=blockText(block);if(str)parts.push(str);}
    if(block.has_children&&item.depth<2&&queue.length<20)queue.push({id:block.id,depth:item.depth+1});
    if(parts.join(' ').length>=700)break;
   }
   cursor=data.has_more?data.next_cursor:null;
  }while(cursor&&parts.join(' ').length<700);
 }
 return parts.join(' ').replace(/\s+/g,' ').trim().slice(0,800);
}
export default async request=>{
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 try{
  const id=new URL(request.url).searchParams.get('id')||'';
  if(!/^[a-f0-9-]{32,36}$/i.test(id))return json({error:'Invalid article ID'},400);
  const page=await notion('pages/'+id);
  const source=await sourceId();
  if(cleanId(page.parent?.data_source_id)!==cleanId(source)||!eligible(page))return json({error:'Article is unavailable'},404);
  const propertyExcerpt=propertyDescription(page.properties);
  if(propertyExcerpt)return json({excerpt:propertyExcerpt,source:'property'});
  const body=await readBody(id);
  return json({excerpt:body,source:body?'body':'empty'});
 }catch(error){return json({error:error.message},502);}
};
