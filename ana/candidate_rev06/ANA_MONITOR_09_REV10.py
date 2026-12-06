"""Refreshable private monitor snapshot; no production process or public service."""
import pathlib,json,csv,html,datetime,hashlib,sqlite3,os
root=pathlib.Path(r'G:\Meu Drive\GPT\NIVEL RDGV')
o=root/'originais/BANCO_MESTRE_ANA/lotes/ANA-09'
idx=max(list(o.glob('INDICE_FILA_ESTACOES_ANA09_REV07_*.json'))+list(o.glob('INDICE_FILA_ESTACOES_ANA09_REV08_*.json'))+list(o.glob('INDICE_FILA_ESTACOES_ANA09_REV09_*.json')),key=lambda p:p.stem.rsplit('_',1)[-1])
data=json.loads(idx.read_bytes())
db=pathlib.Path(os.environ['LOCALAPPDATA'])/'NRDGV_ANA09_REV06/checkpoint.sqlite'
with sqlite3.connect(db.as_uri()+'?mode=ro',uri=True) as q:
    states=dict(q.execute('SELECT state,count(*) FROM jobs GROUP BY state'))
    pend=q.execute('SELECT count(*) FROM discovery').fetchone()[0]
    active=q.execute("SELECT payload FROM jobs WHERE state='IN_FLIGHT'").fetchall()
    byproduct=dict(q.execute("SELECT json_extract(payload,'$.product'),count(*) FROM jobs GROUP BY 1"))
with (root/'originais/BANCO_MESTRE_ANA/matrizes/ANA-05/METADADOS_ESTACOES_ANA05_REV01.csv').open(encoding='utf-8-sig',newline='') as f:
    names={}
    for x in csv.DictReader(f):
        m=json.loads(x['inventario'] or '{}')
        names[x['namespace'],x['codigo']]=m.get('nome') or m.get('Nome') or 'N/D'
products=list(data['stations'][0]['products'])
labels=['Chuva','Cotas','Curvas','Granulometria','Perfis','QA','Resumo descarga','Sedimentos','Vazao','Telem. adotada','Telem. detalhada','HidroSat']
h=html.escape; rows=[]
for x in data['stations']:
    cells=[]
    for p in products:
        v=x['products'][p]
        details='; '.join(w['start']+' a '+w['end']+': '+('USEFUL' if w['verified_useful'] else 'PENDENTE') for w in v['observed_windows'])
        cand=' | '+str(byproduct.get(p,0))+' candidatos' if x['rank']==1 and v['coverage']!='N/A' else ''
        cells.append('<td title="'+h(details or v['state'],quote=True)+'"><b>'+h(v['coverage'])+'</b><small>'+str(v['useful_windows'])+' janelas uteis / '+str(v['unresolved_observed_windows'])+' pend.'+cand+'</small></td>')
    rows.append('<tr><td>'+str(x['rank'])+'</td><td>'+h(x['namespace'])+'</td><td>'+h(x['station'])+'</td><td>'+h(str(names.get((x['namespace'],x['station']),'N/D')))+'</td>'+''.join(cells)+'</tr>')
m=json.loads((o/data['source_focal']).read_bytes())
new_manifest_paths=[]
for station in data['stations']:
    for product in station['products'].values():
        for window in product['observed_windows']:
            if window['verified_useful']:
                for evidence in window['evidence']:
                    path=evidence.get('manifest')
                    if path and path.startswith(('manifests/8a33e76f92f067d4f7c2e827a04a14211bfac9c13be538084a2c0272e7a2899d/','manifests/57f847e82a2cbd8cdac53c93cca4b8e6c8fa94ade6fd65e839749e0930148d86/')):
                        new_manifest_paths.append(path)
new_manifest_paths.extend(data.get('rev08_manifests',[]))
new_manifests=[json.loads((o/path).read_bytes()) for path in sorted(set(new_manifest_paths))]
assert len(new_manifests)>=2 and all(x['readback'] and x['restoration'] for x in new_manifests)
latest=max([m]+[x for x in new_manifests if x['classification']=='USEFUL'],key=lambda x:x['captured_at'])
audit=json.loads((root/'docs/ANA'/data['source_audit']).read_bytes())
paths={x['raw'] for x in audit['results']}|{p for x in audit['results'] for p in x['partitions']}|{m['raw']['path']}|{p['path'] for p in m['partitions']}
paths|={x['raw']['path'] for x in new_manifests}|{p['path'] for x in new_manifests for p in x['partitions']}
archive_bytes=sum((o/p).stat().st_size for p in paths)
page='''<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NRDGV | Acervo ANA | Privado</title><style>body{font:14px system-ui;margin:20px;color:#163047;background:#f5f8fb}header{background:white;padding:18px;border:1px solid #dbe4eb;border-radius:10px}input{padding:10px;width:min(480px,90%);margin:14px 0}section{overflow:auto;max-height:70vh}table{border-collapse:collapse;background:white;width:100%}th,td{padding:8px;border:1px solid #dbe4eb;text-align:left;white-space:nowrap}th{position:sticky;top:0;background:#e9eff5}small{display:block;color:#62717d;font-size:11px}tr:first-child{background:#e5f0fa}</style><header><h1>NRDGV | Acervo ANA</h1><p>Monitor privado de homologacao, atualizado por aquisicoes reconciliadas. Cobertura historica N/D; sem runtime de producao.</p>'''
page+='<p><b>'+str(len(rows))+' estacoes cadastradas | 0 concluidas comprovadamente | '+str(sum(states.values()))+' candidatos GV | '+str(pend)+' pendencias de descoberta</b></p>'
page+='<p>Estados da fila: '+h(str(states))+' | Em voo: '+str(len(active))+' | Ultima aquisicao util: '+h(latest['captured_at'])+' | Brutos e particoes inventariados: '+str(archive_bytes)+' bytes | Velocidade e previsao: N/D</p>'
page+='<p>N/D: denominador historico nao comprovado. N/A: incompatibilidade de namespace comprovada. Janelas observadas nao equivalem a cobertura integral. Fonte: '+h(idx.name)+'</p></header><input id="s" placeholder="Filtrar codigo, nome ou namespace"><section><table><thead><tr><th>Ordem</th><th>Namespace</th><th>Codigo</th><th>Estacao</th>'+''.join('<th>'+h(x)+'</th>' for x in labels)+'</tr></thead><tbody>'+''.join(rows)+'</tbody></table></section><script>const s=document.getElementById("s");s.addEventListener("input",()=>{const q=s.value.toLowerCase();document.querySelectorAll("tbody tr").forEach(r=>r.hidden=!Array.from(r.cells).slice(1,4).some(c=>c.textContent.toLowerCase().includes(q)));});</script></html>'
identity=json.loads(max((root/'docs/ANA').glob('EVIDENCIA_IDENTIDADE_NATIVA_ANA09_REV10_*.json'),key=lambda p:p.name).read_bytes())
year_table=''.join('<tr><td>'+h(p)+'</td><td>'+h(y)+'</td><td>'+str(n)+'</td><td>N/D</td></tr>' for p,y,n in identity['yearly_field_revisions'])
detail='<h2>GV: identidade candidata por produto e ano (V2)</h2><p>Revisoes de campos, nao numero de medicoes nem percentual de cobertura. Equivalencia entre versoes e integracao ao runtime N/D.</p><table><thead><tr><th>Produto</th><th>Ano</th><th>Revisoes de campos</th><th>Cobertura</th></tr></thead><tbody>'+year_table+'</tbody></table>'
page=page.replace('</header>',detail+'</header>')
p=root/'privado'/'ANA_MONITOR_ACERVO_09_REV10.html'
b=page.encode('utf-8')
import tempfile
fd,tmp=tempfile.mkstemp(prefix='.ana-monitor08-',dir=p.parent)
try:
    with os.fdopen(fd,'wb') as f:f.write(b)
    os.replace(tmp,p)
finally:
    if os.path.exists(tmp):os.unlink(tmp)
assert p.read_bytes()==b and page.count('<tr>')==len(rows)+2+len(identity['yearly_field_revisions'])
ev=dict(path=str(p),rows=len(rows),sha256=hashlib.sha256(b).hexdigest(),last_useful=latest['captured_at'],archive_bytes=archive_bytes,states=states,live=False,coverage='NOT_VERIFIED')
out=root/'docs/ANA'/('EVIDENCIA_MONITOR_ANA09_REV10_'+datetime.datetime.now().strftime('%Y%m%d-%H%M%S')+'.json')
with out.open('x',encoding='utf-8') as f:json.dump(ev,f,ensure_ascii=True)
print(json.dumps(ev,ensure_ascii=True))
