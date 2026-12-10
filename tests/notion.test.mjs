import test from 'node:test';
import assert from 'node:assert/strict';
import {eligible, text, dayInLagos, propertyDescription} from '../lib/notion.mjs';
import articlesHandler from '../netlify/functions/articles.mjs';
const page = () => ({id:'12345678-1234-1234-1234-123456789012',properties:{
 "Creator's Name":{title:[{plain_text:'Success Aroyameh'}]},
 'Title of Story':{rich_text:[{plain_text:'A story'}]},
 'Date of Publication':{date:{start:'2026-10-15'}},
 'Cover Image':{files:[{file:{url:'https://prod-files-secure.s3.us-west-2.amazonaws.com/cover.jpg'}}]},
 Status:{status:{name:'Published'}}
}});
test('accepts full published article and rejects each missing required field',()=>{
 assert.equal(eligible(page(),'2026-10-15'),true);
 for(const name of ['Title of Story','Date of Publication','Cover Image','Status']){const p=page();delete p.properties[name];assert.equal(eligible(p,'2026-10-15'),false,name);}
});
test('rejects drafts, future dates, invalid dates and archived pages',()=>{
 for(const change of [p=>p.properties.Status.status.name='Draft',p=>p.properties['Date of Publication'].date.start='2026-10-16',p=>p.properties['Date of Publication'].date.start='invalid',p=>p.archived=true]){const p=page();change(p);assert.equal(eligible(p,'2026-10-15'),false);}
});
test('supports title and select types; handles Lagos midnight',()=>{
 const p=page();p.properties['Title of Story']={title:[{plain_text:'Title'}]};p.properties.Status={select:{name:'Published'}};
 assert.equal(text(p.properties['Title of Story']),'Title');assert.equal(eligible(p,'2026-10-15'),true);
 assert.equal(dayInLagos(new Date('2026-10-14T23:30:00Z')),'2026-10-15');
});
test('API screens rows, passes cursor and never returns private properties or signed image URLs',async()=>{
 const original=globalThis.fetch;process.env.NOTION_TOKEN='test';process.env.NOTION_DATA_SOURCE_ID='source';
 const valid=page();valid.properties.Email={email:'private@example.com'};const draft=page();draft.properties.Status.status.name='Draft';
 globalThis.fetch=async(url,options)=>{assert.ok(url.endsWith('/data_sources/source/query'));assert.equal(JSON.parse(options.body).start_cursor,'next');return Response.json({results:[valid,draft],has_more:true,next_cursor:'more'});};
 try{const response=await articlesHandler(new Request('https://example.com/.netlify/functions/articles?cursor=next'));const data=await response.json();assert.equal(data.articles.length,1);assert.equal(data.nextCursor,'more');assert.equal(data.articles[0].creator,'Success Aroyameh');assert.deepEqual(Object.keys(data.articles[0]),['id','title','creator','date','image','sanityArticle']);assert.ok(!JSON.stringify(data).includes('private@example.com'));assert.ok(!JSON.stringify(data).includes('amazonaws'));}
 finally{globalThis.fetch=original;delete process.env.NOTION_TOKEN;delete process.env.NOTION_DATA_SOURCE_ID;}
});

test('recap 2026 query is constrained to the calendar year and includes excerpt metadata',async()=>{
 const original=globalThis.fetch;
 const previousToken=process.env.NOTION_TOKEN,previousSource=process.env.NOTION_DATA_SOURCE_ID;
 process.env.NOTION_TOKEN='test';process.env.NOTION_DATA_SOURCE_ID='source';
 const p=page();p.properties.Excerpt={rich_text:[{plain_text:'The artist explores a new visual language.'}]};
 globalThis.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);
  assert.deepEqual(body.filter,{and:[
   {property:'Date of Publication',date:{on_or_after:'2026-01-01'}},
   {property:'Date of Publication',date:{on_or_before:'2026-12-31'}}
  ]});
  return Response.json({results:[p],has_more:false,next_cursor:null});
 };
 try{
  const response=await articlesHandler(new Request('https://example.com/.netlify/functions/articles?year=2026'));
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.articles[0].excerpt,'The artist explores a new visual language.');
  assert.equal(data.articles[0].date,'2026-10-15');
 }finally{
  globalThis.fetch=original;
  if(previousToken===undefined)delete process.env.NOTION_TOKEN;else process.env.NOTION_TOKEN=previousToken;
  if(previousSource===undefined)delete process.env.NOTION_DATA_SOURCE_ID;else process.env.NOTION_DATA_SOURCE_ID=previousSource;
 }
});
test('recap rejects invalid calendar years',async()=>{
 const response=await articlesHandler(new Request('https://example.com/.netlify/functions/articles?year=2026oops'));
 assert.equal(response.status,400);
});

test('recap descriptions resolve both historical and current Notion property labels',()=>{
 const properties={
  'Story Description':{rich_text:[{plain_text:'  A carefully documented creative process.  '}]}
 };
 assert.equal(propertyDescription(properties),'A carefully documented creative process.');
 assert.equal(propertyDescription({'Description of Story':{rich_text:[{plain_text:'Another description.'}]}}),'Another description.');
 assert.equal(propertyDescription({'Article Body':{rich_text:[{plain_text:'A long feature on design.'}]}}),'A long feature on design.');
 assert.equal(propertyDescription({'Creator Email':{rich_text:[{plain_text:'private@example.com'}]}}),'');
});
test('recap article feed uses the story description property when Excerpt is missing',async()=>{
 const original=globalThis.fetch,prevToken=process.env.NOTION_TOKEN,prevSource=process.env.NOTION_DATA_SOURCE_ID;
 process.env.NOTION_TOKEN='test';process.env.NOTION_DATA_SOURCE_ID='source';
 const p=page();p.properties['Story Description']={rich_text:[{plain_text:'Story description available on Notion.'}]};
 globalThis.fetch=async()=>Response.json({results:[p],has_more:false,next_cursor:null});
 try{
  const response=await articlesHandler(new Request('https://example.com/.netlify/functions/articles?year=2026'));
  assert.equal((await response.json()).articles[0].excerpt,'Story description available on Notion.');
 }finally{
  globalThis.fetch=original;
  if(prevToken===undefined)delete process.env.NOTION_TOKEN;else process.env.NOTION_TOKEN=prevToken;
  if(prevSource===undefined)delete process.env.NOTION_DATA_SOURCE_ID;else process.env.NOTION_DATA_SOURCE_ID=prevSource;
 }
});

test('all-editorial feed includes published Sanity-tagged stories and identifies their origin',async()=>{
 const previous=globalThis.fetch;
 const token=process.env.NOTION_TOKEN,source=process.env.NOTION_DATA_SOURCE_ID;
 process.env.NOTION_TOKEN='test';process.env.NOTION_DATA_SOURCE_ID='source';
 const sanity=page();sanity.properties['Sanity Article']={checkbox:true};
 const regular=page();regular.id='fedcba98-1234-1234-1234-123456789012';
 regular.properties['Sanity Article']={checkbox:false};
 globalThis.fetch=async(url,options)=>{
  const request=JSON.parse(options.body);
  assert.deepEqual(request.filter,{property:'Date of Publication',date:{is_not_empty:true}});
  return Response.json({results:[sanity,regular],has_more:false,next_cursor:null});
 };
 try{
  const response=await articlesHandler(new Request('https://example.com/.netlify/functions/articles?archive=1'));
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.articles.length,2);
  assert.deepEqual(result.articles.map(article=>article.sanityArticle),[true,false]);
 }finally{
  globalThis.fetch=previous;
  if(token===undefined)delete process.env.NOTION_TOKEN;else process.env.NOTION_TOKEN=token;
  if(source===undefined)delete process.env.NOTION_DATA_SOURCE_ID;else process.env.NOTION_DATA_SOURCE_ID=source;
 }
});
