import { notion, sourceId, eligible, text, fields, json, propertyDescription } from '../../lib/notion.mjs';
export default async request => {
  if (request.method !== 'GET') return json({error:'Method not allowed'},405);
  try {
    const id = await sourceId();
    const year = new URL(request.url).searchParams.get('year');
    if(year && !/^20\d{2}$/.test(year)) return json({error:'Invalid year'},400);
    // Server-side date filter reduces pagination; final checks handle rich-text/title
    // and status/select property variations without guessing from a CSV export.
    const data = await notion(`data_sources/${id}/query`, {
      page_size:100,
      ...(new URL(request.url).searchParams.get('cursor') ? {start_cursor:new URL(request.url).searchParams.get('cursor')} : {}),
      filter:year ? {and:[{property:fields.date,date:{on_or_after:`${year}-01-01`}},{property:fields.date,date:{on_or_before:`${year}-12-31`}}]} : { property:fields.date, date:{is_not_empty:true} },
      sorts:[{property:fields.date,direction:'descending'}]
    });
    return json({articles:data.results.filter(p => eligible(p)).map(p => ({
      id:p.id, title:text(p.properties[fields.title]), creator:text(p.properties["Creator's Name"]), date:p.properties[fields.date].date.start,
      image:`/.netlify/functions/image?id=${encodeURIComponent(p.id)}`,
      sanityArticle: Boolean(p.properties['Sanity Article']?.checkbox),
      ...((year||new URL(request.url).searchParams.get('archive')==='1') ? {excerpt: propertyDescription(p.properties)} : {})
    })), nextCursor:data.has_more ? data.next_cursor : null});
  } catch(e) { return json({error:e.message},502); }
};
