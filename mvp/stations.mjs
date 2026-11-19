// Estações do mapa público SGB/SACE Doce (consulta em 19/11/2026).
// Ordenação dos ramos para exibição esquemática; não representa distância,
 // velocidade ou tempo de propagação de cheia.
export const SOURCE_URL = 'https://sace.sgb.gov.br/doce/';
export const STATIONS = Object.freeze([
  {id:102,name:'Ponte Nova',river:'Rio Piranga',altitude_m:350,code_ana:'56110005',line:'doce'},
  {id:8551,name:'Cachoeira dos Óculos',river:'Rio Doce',altitude_m:250,code_ana:null,line:'doce'},
  {id:150,name:'Belo Oriente',river:'Rio Doce',altitude_m:220,code_ana:'56719998',line:'doce'},
  {id:8501,name:'Rio Piracicaba',river:'Rio Piracicaba',altitude_m:748,code_ana:null,line:'piracicaba'},
  {id:153,name:'Nova Era Telemétrica',river:'Rio Piracicaba',altitude_m:550,code_ana:'56661000',line:'piracicaba'},
  {id:151,name:'Mário de Carvalho',river:'Rio Piracicaba',altitude_m:232,code_ana:'56696000',line:'piracicaba'},
  {id:152,name:'Naque Velho',river:'Rio Santo Antônio',altitude_m:240,code_ana:'56825000',line:'santo-antonio'},
  {id:50,name:'Governador Valadares',river:'Rio Doce',altitude_m:150,code_ana:'56850000',line:'gv'}
]);
export const LINES = Object.freeze([
  {id:'doce',name:'Rio Piranga / Doce',nodes:[102,8551,150]},
  {id:'piracicaba',name:'Rio Piracicaba',nodes:[8501,153,151]},
  {id:'santo-antonio',name:'Rio Santo Antônio',nodes:[152]},
  {id:'gv',name:'Chegada a Governador Valadares',nodes:[50]}
]);
const isValidTime = text => typeof text==='string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(text) && !Number.isNaN(Date.parse(text));
/** A leitura é a última cota publicada na régua local, NÃO a altitude da estação. */
export function normalizedStationReading(row,id,now=Date.now()){
  if(!row || row.station_id!==id || row.source!=='SGB/SACE' || !isValidTime(row.observed_at) ||
      !isValidTime(row.checked_at) ||
      typeof row.level_cm!=='number'|| !Number.isFinite(row.level_cm)||
      row.level_cm<0 || row.level_cm>2000 ||
      Date.parse(row.observed_at)>now+5*60000 ||
      Date.parse(row.checked_at)>now+5*60000 ||
      Date.parse(row.observed_at)>Date.parse(row.checked_at) ||
      typeof row.evidence_sha256!=='string'||!/^[0-9a-fA-F]{64}$/.test(row.evidence_sha256)||
      row.source_url!==SOURCE_URL)return null;
  return {level_cm:row.level_cm,observed_at:row.observed_at,checked_at:row.checked_at,
          age_minutes:Math.max(0,Math.round((now-Date.parse(row.observed_at))/60000))};
}
export function stationPayload(rows=[],now=Date.now()){
  const all=new Map(STATIONS.map(st=>[st.id,{
    ...st,reading:null,status:'unavailable'
  }]));
  for(const row of rows){
    if(!all.has(row.station_id))continue;
    const normalized=normalizedStationReading(row,row.station_id,now);
    if(normalized){
      const prev=all.get(row.station_id).reading;
      if(!prev||Date.parse(normalized.observed_at)>Date.parse(prev.observed_at))
        Object.assign(all.get(row.station_id),{reading:normalized,status:normalized.age_minutes>60?'older_publication':'published'});
    }
  }
  return {schema:'nivel-rdgv.stations.v1',checked_at:new Date(now).toISOString(),source:'SGB/SACE',
          source_url:SOURCE_URL,stations:[...all.values()]};
}
