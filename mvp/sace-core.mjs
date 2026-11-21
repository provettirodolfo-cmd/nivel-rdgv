// Núcleo puro P-A01, adaptado para Cloudflare Workers sem node:fs/crypto.
// A ferramenta manual de evidências permanece independente e inalterada.
export const CONTRACT='nivel-rdgv.official-readings.v1';
export const SOURCE_URL='https://sace.sgb.gov.br/doce/';
export const GEOJSON_URL=SOURCE_URL+'api/geojson/point';
export const REPORT_URL=SOURCE_URL+'dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr';
const strip=value=>value.replace(/<[^>]*>/g,'').replace(/&(nbsp|#160);/gi,' ')
 .replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>')
 .replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n))).trim();
export function parseDwrHtml(raw){
 if(/handleBatchException|handleException\(/.test(raw))throw Error('DWR_EXCEPTION');
 const m=raw.match(/dwr\.engine\.remote\.handleCallback\("0","0",("(?:\\.|[^"\\])*")\);/s);
 if(!m)throw Error('DWR_CALLBACK_MISSING');
 let html;
 try{html=JSON.parse(m[1].replace(/\\'/g,"'"))}catch{throw Error('DWR_CALLBACK_ENCODING')}
 if(!html.includes('tableRelatorio')||!/<\/table>/i.test(html))throw Error('DWR_REPORT_TABLE_INCOMPLETE');
 return html;
}
export function parseReport(html){
 const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
  .map(m=>[...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(c=>strip(c[1])))
  .filter(c=>c.length>=3);
 const header=rows.findIndex(r=>r.some(c=>c.toLowerCase()==='data')&&
   r.some(c=>c.toLowerCase()==='hora'));
 if(header<0)throw Error('TABLE_HEADER_MISSING');
 const dateColumn=rows[header].findIndex(c=>c.toLowerCase()==='data');
 const hourColumn=rows[header].findIndex(c=>c.toLowerCase()==='hora');
 const columns=rows[header].map((v,i)=>/\bcota\s*\(cm\)/i.test(v)?i:-1).filter(i=>i>=0);
 if(!columns.length)throw Error('COTA_CM_COLUMN_MISSING');
 const readings=[];let badTimes=0,partialRows=0;
 for(const cells of rows.slice(header+1)){
  const date=(cells[dateColumn]||'').trim(),hour=(cells[hourColumn]||'').trim();
  if(!/^\d{2}\/\d{2}\/\d{4}$/.test(date)||!/^\d{2}:\d{2}$/.test(hour))continue;
  const instant=parseLocalClock(date,hour);
  if(!instant){badTimes++;continue}
  let valid=0;
  for(const col of columns){
   const raw=(cells[col]||'').replace(/\s/g,'');
   if(!/^(?:\d+)(?:[,.]\d+)?$/.test(raw))continue;
   const level=Number(raw.replace(',','.'));
   if(!Number.isFinite(level)||level<0)continue;
   valid++;readings.push({level_cm:level,observed_at_raw:date+' '+hour,observed_at_local:instant,sensor:rows[header][col]});
  }
  if(!valid)partialRows++;
 }
 return {readings,badTimes,partialRows,columns:columns.map(i=>rows[header][i])};
}
function parseLocalClock(date,hour){
 const [d,m,y]=date.split('/').map(Number),[h,min]=hour.split(':').map(Number);
 if(y<2000||y>2100||m<1||m>12||h>23||min>59)return null;
 const normalized=new Date(Date.UTC(y,m-1,d,h,min));
 if(normalized.getUTCFullYear()!==y||normalized.getUTCMonth()!==m-1||normalized.getUTCDate()!==d||normalized.getUTCHours()!==h)return null;
 return [y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')+'T'+hour+':00';
}
export const reportHttpAcceptable=status=>status===200;
export function decideReading(parsed,stationTimezone,checkedAt){
 if(parsed.badTimes&&parsed.readings.length)return {status:'invalid',error_code:'INVALID_MEASUREMENT_CLOCK',error_detail:'Há uma data inválida na mesma tabela; última medição não é certificável.'};
 if(!parsed.readings.length)return {status:parsed.badTimes?'invalid':'unavailable',
  error_code:parsed.badTimes?'INVALID_MEASUREMENT_CLOCK':'NO_NUMERIC_COTA',
  error_detail:parsed.badTimes?'Linhas com datas inválidas e sem cota validada.':'Tabela oficial sem cota numérica recuperável.'};
 if(stationTimezone!=='GMT-3')return {status:'invalid',error_code:'AMBIGUOUS_TIMEZONE',error_detail:'O cadastro SACE não confirma GMT-3 para a estação.'};
 const latest=parsed.readings.sort((a,b)=>b.observed_at_local.localeCompare(a.observed_at_local))[0];
 const same=parsed.readings.filter(r=>r.observed_at_local===latest.observed_at_local);
 if(new Set(same.map(r=>r.level_cm)).size>1)return {status:'invalid',error_code:'CONFLICTING_COTA_SENSORS',error_detail:'Sensores da cota discordam no horário mais recente.'};
 const at=latest.observed_at_local+'-03:00';
 if(!Number.isFinite(Date.parse(at))||Date.parse(at)>Date.parse(checkedAt)+5*60000)return {status:'invalid',error_code:'INVALID_MEASUREMENT_CLOCK',error_detail:'Relógio de medição impossível ou posterior à consulta.'};
 return {status:'published',level_cm:latest.level_cm,observed_at:at,
  ...(parsed.partialRows?{warnings:['PARTIAL_ROWS_WITHOUT_COTA']}:{}),
  observed_at_raw:latest.observed_at_raw,source_sensor:latest.sensor,time_basis:'SACE GeoJSON fusoHorario=GMT-3'};
}
