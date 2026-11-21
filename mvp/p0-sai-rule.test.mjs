import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const code=readFileSync(new URL('./site/p0-live.js',import.meta.url),'utf8');
const SRC='https://sace.sgb.gov.br/doce/';
const DWR=SRC+'dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr';
const settle=()=>new Promise(ok=>setTimeout(ok,12));
function ui(cm){
 const map=new Map(),el=id=>{
  if(!map.has(id))map.set(id,{textContent:'',classList:{add(){},remove(){},toggle(){}},
   listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}});
  return map.get(id);
 };
 const document={getElementById:el,querySelector:()=>null,querySelectorAll:()=>[]};
 const now=new Date().toISOString();
 const snapshot={schema:'nivel-rdgv.publication.v1',station_code:'56850000',
  source:'SGB/SACE',source_url:SRC,status:'published',checked_at:now,
  reading:{level_cm:cm,observed_at:new Date(Date.now()-15*60000).toISOString(),
   evidence_sha256:'a'.repeat(64),publication_url:DWR},
  last_query:{status:'published',checked_at:now}};
 const window={__P0_OFFLINE:true,__P0_SNAPSHOT:snapshot,
  __P0_STATIONS:{schema:'nivel-rdgv.stations.v1',source:'SGB/SACE',source_url:SRC,stations:[]},
  __P0_FROZEN_AT:now};
 runInNewContext(code,{document,window,Date,Intl});
 return {el,snapshot};
}
test('R01/SAI: em faixa exibe cálculo e ressalvas explícitas',async()=>{
 for(const [cm,result] of [[338,'1,94 m'],[354,'2,10 m'],[365,'2,21 m']]){
  const d=ui(cm);await settle();
  assert.equal(d.el('reference-saae-level').textContent,'≈ '+result);
  assert.match(d.el('reference-saae-method').textContent,/CPRM\/SGB medido − 1,44 m/);
  assert.match(d.el('reference-saae-method').textContent,/não leitura SAAE nem conversão oficial/);
  assert.match(d.el('saae-card-type').textContent,/SAI \/ SAAE estimado R01/);
  assert.equal(d.el('reference-cprm-level').textContent,(cm/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' m');
 }
});
test('R01/SAI: não extrapola, não produz leitura local por ausência',async()=>{
 for(const cm of [201,337,366]){
  const d=ui(cm);await settle();
  assert.equal(d.el('reference-saae-level').textContent,'Sem estimativa');
  assert.match(d.el('reference-saae-method').textContent,/Fora dessa faixa/);
 }
 const d=ui(354);await settle();
 d.snapshot.status='unavailable';await d.el('refresh').listeners.click();await settle();
 assert.equal(d.el('reference-cprm-level').textContent,'Indisponível');
 assert.equal(d.el('reference-saae-level').textContent,'Sem estimativa');
});
