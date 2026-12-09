import { notion, sourceId, eligible, cleanId, json } from '../../lib/notion.mjs';
// Read only a published article's first paragraph blocks; never expose full Notion page internals.
export default async request => {
 if(request.method!=='GET')return json({error:'Method not allowed'},405);
 try {
  const id=new URL(request.url).searchParams.get('id')||'';
  if(!/^[a-f0-9-]{32,36}$/i.test(id))return json({error:'Invalid article ID'},400);
  const page=await notion('pages/'+id);
  const source=await sourceId();
  if(cleanId(page.parent?.data_source_id)!==cleanId(source)||!eligible(page))return json({error:'Article is unavailable'},404);
  const blocks=await notion('blocks/'+id+'/children?page_size=100');
  const parts=[];
  for(const block of blocks.results||[]){
   if(!['paragraph','quote','heading_2','heading_3','bulleted_list_item','numbered_list_item'].includes(block.type))continue;
   const rich=block[block.type]?.rich_text||[];
   const value=rich.map(item=>item.plain_text||item.text?.content||'').join('').trim();
   if(value)parts.push(value);
   if(parts.join(' ').length>440)break;
  }
  return json({excerpt:parts.join(' ').slice(0,520)});
 }catch(error){return json({error:error.message},502);}
};
