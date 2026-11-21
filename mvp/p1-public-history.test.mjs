import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('./site/p1-history.js',import.meta.url),'utf8');
class E{
 constructor(tag='div'){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.events={};
  this.textContent='';this.hidden=false;this.visibilityState='visible';}
 setAttribute(k,v){this.attrs[k]=String(v)}
 appendChild(e){this.children.push(e);return e}
 replaceChildren(...els){this.children=els}
 addEventListener(k,fn){this.events[k]=fn}
 querySelector(s){return this.items?.[s]}
 querySelectorAll(s){return this.items?.[s]||[]}
}
function fixture({offline=false,wrongSchema=false,noPoints=false,fail=false}={}){
 const root=new E('section'),doc=new E('document'),chart=new E('svg'),empty=new E(),strong=new E(),small=new E();
 const note=new E(),title=new E(),summary=Array.from({length:4},()=>new E('b'));
 const btn=['24 h','48 h','7 dias','30 dias'].map(period=>{const b=new E('button');b.dataset.period=period;return b});
 empty.items={'strong':strong,'small':small};
 root.items={'.chart svg':chart,'.chart-empty':empty,'.summary-row b':summary,'[data-period]':btn};
 doc.items={'section.history':root};
 doc.getElementById=k=>({'period-note':note,'summary-title':title})[k];
 doc.createElementNS=(_,tag)=>new E(tag);
 const calls=[];
 const now=Date.now();
 const iso=m=>new Date(now-m*60000).toISOString();
 const points=noPoints?[]:[{observed_at:iso(140),level_cm:201,checked_at:iso(0)},
  {observed_at:iso(125),level_cm:202,checked_at:iso(0)},
  {observed_at:iso(20),level_cm:203,checked_at:iso(0)},
  {observed_at:iso(5),level_cm:204,checked_at:iso(0)}];
 const fetch=async url=>{
  calls.push(url);
  if(fail)throw Error('offline');
  return {ok:true,json:async()=>({schema:wrongSchema?'invalido':'nivel-rdgv.history.v1',
   source:'SGB/SACE',station_code:'56850000',
   window_hours:Number(new URL(url,'https://site.invalid').searchParams.get('hours')),points})};
 };
 runInNewContext(source,{document:doc,window:{__P0_OFFLINE:offline},fetch,setInterval(){},Date,
  Intl,Map,Math,Number,Object,Array,String,Error,URL});
 return {root,doc,chart,empty,note,title,summary,btn,calls,strong,small};
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,15));
test('P1 real: quatro janelas, estatísticas e quebra de lacunas',async()=>{
 const d=fixture();await settle();
 assert.deepEqual(d.calls,['/api/history?hours=24']);
 assert.equal(d.empty.hidden,true);
 assert.equal(d.chart.children.filter(e=>e.tag==='polyline').length,2);
 assert.equal(d.summary[1].textContent,'2,04 m');
 assert.equal(d.summary[2].textContent,'2,01 m');
 assert.match(d.note.textContent,/4 medições oficiais/);
 assert.match(d.note.textContent,/lacuna/);
 for(const [i,h] of [48,168,720].entries()){
  d.btn[i+1].events.click();await settle();
  assert.equal(d.calls.at(-1),'/api/history?hours='+h);
  assert.equal(d.btn[i+1].attrs['aria-pressed'],'true');
 }
});
test('P1 sem dados: não desenha pontos sintéticos',async()=>{
 const d=fixture({noPoints:true});await settle();
 assert.equal(d.empty.hidden,false);
 assert.match(d.strong.textContent,/Sem medições/);
 assert.equal(d.chart.children.length,0);
 assert.equal(d.summary[0].textContent,'—');
});
test('P1 erro de API ou contrato: estado indisponível, sem gráfico falso',async()=>{
 for(const opts of [{fail:true},{wrongSchema:true}]){
  const d=fixture(opts);await settle();
  assert.match(d.strong.textContent,/indisponível/);
  assert.equal(d.chart.children.length,0);
 }
});
test('P1 prévia offline: não realiza solicitações à internet',()=>{
 const d=fixture({offline:true});
 assert.equal(d.calls.length,0);
});
