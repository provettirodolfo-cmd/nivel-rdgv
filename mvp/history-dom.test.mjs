import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

class FakeElement{
 constructor(tag='div',id=''){this.tag=tag;this.id=id;this.children=[];this.attributes={};
  this.events={};this.dataset={};this.textContent='';this.classList={
   add(){},remove(){},toggle(){}};}
 setAttribute(key,value){this.attributes[key]=String(value);}
 appendChild(child){this.children.push(child);return child;}
 replaceChildren(...children){this.children=children;}
 addEventListener(type,callback){this.events[type]=callback;}
}
const sleep=()=>new Promise(resolve=>setTimeout(resolve,20));
test('DOM: curva renderiza pontos reais sem conectar lacunas de 90 minutos',async()=>{
 const ids=['refresh-message','current-level','current-message','measured-at','source-name',
  'last-query-status','status-pill','refresh','history-info','history-chart','history-rows'];
 const elements=new Map(ids.map(id=>[id,new FakeElement('div',id)]));
 const buttons=[24,48,168,720].map(h=>{const b=new FakeElement('button');b.dataset.historyHours=String(h);return b});
 const now=Date.now(),iso=min=>new Date(now-min*60000).toISOString();
 const points=[140,125,20,5].map((min,i)=>({observed_at:iso(min),level_cm:241+i,
  checked_at:new Date(now).toISOString(),evidence_sha256:'a'.repeat(64)}));
 const calls=[];
 const payload={schema:'nivel-rdgv.history.v1',station_code:'56850000',
  source:'SGB/SACE',window_hours:24,points};
 const snapshot={schema:'nivel-rdgv.publication.v1',station_code:'56850000',
  source:'SGB/SACE',source_url:'https://sace.sgb.gov.br/doce/',
  status:'published',checked_at:new Date(now).toISOString(),reading:{
   ...points.at(-1),
   publication_url:'https://sace.sgb.gov.br/doce/dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr'},
  last_query:{status:'published',checked_at:new Date(now).toISOString()}};
 const sandbox={document:{getElementById:id=>elements.get(id),
   querySelectorAll:()=>buttons,createElement:tag=>new FakeElement(tag),
   createElementNS:(_,tag)=>new FakeElement(tag)},
  fetch:async url=>{calls.push(url);return {ok:true,json:async()=>url.includes('/api/history')?
    {...payload,window_hours:Number(new URL(url,'https://local.test').searchParams.get('hours'))}:snapshot}},
  setInterval:()=>0,Date,Intl,Number,Math,RegExp,Array,Object,String,Error,URL};
 const source=readFileSync(new URL('./site/app.js',import.meta.url),'utf8');
 runInNewContext(source,sandbox);await sleep();
 assert.equal(elements.get('history-info').textContent,'4 medições oficiais na janela selecionada. Lacunas não são interpoladas.');
 const svg=elements.get('history-chart').children[0];
 assert.equal(svg.tag,'svg');
 assert.equal(svg.children.filter(el=>el.tag==='polyline').length,2);
 assert.equal(svg.children.filter(el=>el.tag==='circle').length,4);
 assert.equal(elements.get('history-rows').children.length,4);
 assert.equal(elements.get('current-level').textContent,'2,44 m');
 assert.ok(calls.some(url=>url==='/api/history?hours=24'));
 await buttons[1].events.click();await sleep();
 assert.ok(calls.some(url=>url==='/api/history?hours=48'));
 assert.equal(buttons[1].attributes['aria-pressed'],'true');
});
