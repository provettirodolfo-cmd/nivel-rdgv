import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDwrHtml, parseReport,decideReading,reportHttpAcceptable,CONTRACT,REPORT_URL,GEOJSON_URL} from './sace-official-collector.mjs';

function wrap(html){return '//#DWR-REPLY\n' + 'dwr.engine.remote.handleCallback("0","0",'+JSON.stringify(html)+');';}
function table(rows,header=['Data','Hora','GV Cota (cm) GOES']) {
 return '<html><table id="tableRelatorio">'+
 '<tr>'+header.map(c=>'<td>'+c+'</td>').join('')+'</tr>'+
 rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+
 '</table></html>';
}
const checked='2026-11-19T12:00:00Z';
test('endereços do contrato são SACE oficiais',()=>{
 assert.equal(CONTRACT,'nivel-rdgv.official-readings.v1');
 assert.match(REPORT_URL,/^https:\/\/sace\.sgb\.gov\.br\/doce\/dwr\//);
 assert.match(GEOJSON_URL,/\/api\/geojson\/point$/);
});
test('DWR realista é decodificado sem executar JavaScript',()=>{
 const html=table([['18/11/2026','08:15','<span> 257</span>']]);
 assert.equal(parseDwrHtml(wrap(html)),html);
});
test('última cota por data e hora, não por ordem da linha',()=>{
 const r=parseReport(table([['18/11/2026','18:00','270'],['18/11/2026','11:00','250']]));
 const d=decideReading(r,'GMT-3',checked);
 assert.equal(d.status,'published');
 assert.equal(d.level_cm,270);
 assert.equal(d.observed_at,'2026-11-18T18:00:00-03:00');
 assert.equal(d.observed_at_raw,'18/11/2026 18:00');
});
test('zero explicitamente publicado é legítimo',()=>{
 const d=decideReading(parseReport(table([['18/11/2026','18:00','0']])), 'GMT-3',checked);
 assert.equal(d.status,'published');
 assert.equal(d.level_cm,0);
});
test('publicação antiga não é falha de coleta',()=>{
 const d=decideReading(parseReport(table([['01/09/2026','01:00','210']])), 'GMT-3',checked);
 assert.equal(d.status,'published');
});
test('cota ausente permanece null e indisponível',()=>{
 const d=decideReading(parseReport(table([['18/11/2026','18:00','-']])), 'GMT-3',checked);
 assert.equal(d.status,'unavailable');
 assert.equal(d.level_cm,undefined);
});
test('fuso não identificado bloqueia conversão',()=>{
 const d=decideReading(parseReport(table([['18/11/2026','18:00','220']])), 'GMT',checked);
 assert.equal(d.status,'invalid');
 assert.equal(d.error_code,'AMBIGUOUS_TIMEZONE');
});
test('horário futuro bloqueado',()=>{
 const d=decideReading(parseReport(table([['20/11/2026','18:00','220']])), 'GMT-3',checked);
 assert.equal(d.status,'invalid');
 assert.equal(d.error_code,'INVALID_MEASUREMENT_CLOCK');
});
test('data civil impossível bloqueada',()=>{
 const d=decideReading(parseReport(table([['31/02/2026','18:00','220']])), 'GMT-3',checked);
 assert.equal(d.status,'invalid');
 assert.equal(d.error_code,'INVALID_MEASUREMENT_CLOCK');
});
test('discordância simultânea de sensores é inválida',()=>{
 const html=table([['18/11/2026','18:00','210','215']],['Data','Hora','Cota (cm) GOES','Cota (cm) manual']);
 const d=decideReading(parseReport(html),'GMT-3',checked);
 assert.equal(d.status,'invalid');
 assert.equal(d.error_code,'CONFLICTING_COTA_SENSORS');
});
test('erro DWR não é tabela válida',()=>{
 assert.throws(()=>parseDwrHtml("dwr.engine.remote.handleBatchException('error')"),/DWR_EXCEPTION/);
});

test('HTTP 206 não é prova integral mesmo quando response.ok é true',()=>{
 assert.equal(reportHttpAcceptable(200),true);
 assert.equal(reportHttpAcceptable(206),false);
 assert.equal(reportHttpAcceptable(429),false);
});
test('DWR sintaticamente válido mas com tabela truncada é rejeitado',()=>{
 const html='<table id="tableRelatorio"><tr><td>Data</td><td>Hora</td><td>Cota (cm)</td></tr>';
 assert.throws(()=>parseDwrHtml(wrap(html)),/DWR_REPORT_TABLE_INCOMPLETE/);
});
test('linha parcial não apaga cota anterior válida',()=>{
 const rows=[['19/11/2026','08:00','-'],['19/11/2026','07:45','190']];
 const d=decideReading(parseReport(table(rows)),'GMT-3',checked);
 assert.equal(d.status,'published');
 assert.equal(d.level_cm,190);
 assert.deepEqual(d.warnings,['PARTIAL_ROWS_WITHOUT_COTA']);
});
test('data impossível concomitante impede promover cota anterior',()=>{
 const rows=[['31/02/2026','08:00','210'],['18/11/2026','08:00','190']];
 const d=decideReading(parseReport(table(rows)),'GMT-3',checked);
 assert.equal(d.status,'invalid');
});
