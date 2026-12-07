"""Browser acceptance: no unauthenticated risk classification, source identity, stale/invalid, gap preservation."""
import sys, re, datetime as dt
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE='https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev'
SITE=Path(__file__).parent/'site'
SRC='https://sace.sgb.gov.br/doce/'
DWR=SRC+'dwr/call/plaincall/RelatorioService.gerarRelatorioVerDados.dwr'
def iso(t):return t.isoformat().replace('+00:00','Z')
def fixture(cm,invalid=False,stale=False):
 now=dt.datetime.now(dt.timezone.utc)
 observed=now-dt.timedelta(minutes=90 if stale else 5)
 return dict(schema='nivel-rdgv.publication.v1',source='SGB/SACE',source_url=SRC,station_code='56850000',status='unavailable' if invalid else 'published',checked_at=iso(now),reading=dict(level_cm=cm,observed_at=iso(observed),publication_url=DWR,evidence_sha256='a'*64),last_query=dict(status='published',checked_at=iso(now)))
def history(hours,cm):
 now=dt.datetime.now(dt.timezone.utc)
 # Rise through every boundary, recede through all, preserve a >45 min gap.
 levels=[280,400,280,cm]
 mins=[120,105,90,5]
 return dict(schema='nivel-rdgv.history.v1',source='SGB/SACE',source_url=SRC,station_code='56850000',window_hours=hours,points=[dict(level_cm=v,observed_at=iso(now-dt.timedelta(minutes=m)),checked_at=iso(now),evidence_sha256='a'*64) for v,m in zip(levels,mins)])
def validate(page,width,cm=None,band=None):
 page.set_viewport_size(dict(width=width,height=844))
 page.wait_for_function("document.querySelector('#history-chart svg') && document.querySelector('#history-chart svg').viewBox.baseVal.width===document.querySelector('#history-chart').clientWidth")
 r=page.evaluate("""() => {
 const q=s=>document.querySelector(s), a=s=>[...document.querySelectorAll(s)],rect=s=>q(s).getBoundingClientRect(),css=s=>getComputedStyle(q(s));
 const svg=q('#history-chart svg'), cp=a('.chart-cprm.chart-axis-value'), sa=a('.chart-saae.chart-axis-value');
 const lines=a('[data-threshold-cm]').filter(x=>x.dataset.thresholdCm);
 const paths=a('[data-curve-band]'), bands=a('[data-reference-band]');
 const num=e=>Number(e.textContent.replace(',','.'));
 return {band:q('.hero').dataset.band,background:css('.hero').backgroundImage,c1:css('#current-level').color,c2:css('#reference-saae-level').color,
  size1:css('#current-level').fontSize,size2:css('#reference-saae-level').fontSize,
  fit:rect('#current-level').right<=rect('.other-level').left+1 && rect('#reference-saae-level').right<=rect('.hero').right+1,
  noOverlap:rect('.hero-reference').bottom<=rect('.hero-metadata').top,scroll:document.documentElement.scrollWidth,
  axes:cp.map((e,i)=>Math.round((num(e)-num(sa[i]))*100)),aligned:cp.every((e,i)=>e.getAttribute('y')===sa[i].getAttribute('y')&&Number(sa[i].getAttribute('x'))<Number(e.getAttribute('x'))),
  bands:bands.map(e=>[e.dataset.referenceBand,e.getAttribute('fill-opacity')]),thresholds:lines.map(e=>Number(e.dataset.thresholdCm)).sort((a,b)=>a-b),
  paths:paths.map(p=>[p.dataset.curveBand,p.getAttribute('d')]),ys:lines.map(e=>Number(e.getAttribute('y1'))),points:a('circle[data-level-cm]').length,
  last:q('#current-level').textContent,estimate:q('#reference-saae-level').textContent,official:q('#sgb-reference').textContent,
  labels:a('.chart-time-tick').map(e=>{const b=e.getBoundingClientRect();return [b.left,b.right,b.bottom]}),bounds:[svg.getBoundingClientRect().left,svg.getBoundingClientRect().right,svg.getBoundingClientRect().bottom],
  legendBelow:rect('.history-reference').top>=rect('#history-chart').bottom,stale:q('#status-pill').textContent};
 }""")
 assert r['scroll']==width and r['fit'] and r['noOverlap'] and r['size1']==r['size2'],r
 assert r['aligned'] and all(x==123 for x in r['axes']),r
 assert not r['thresholds'] and not r['bands'] and r.get('band') is None and r['c1']!=r['c2'],r
 assert r['legendBelow'],r
 for i,b in enumerate(r['labels']):
  assert b[0]>=r['bounds'][0]-1 and b[1]<=r['bounds'][1]+1 and b[2]<=r['bounds'][2]+1 and (i==0 or b[0]>=r['labels'][i-1][1]+3),r
 if band:
  assert r['points']==4 and len(r['paths'])==1,r
  assert r['paths'][0][0]=='measurement' and r['paths'][0][1].count('M ')==2,r
  assert 'não verificada' in r['official'],r
 print(width,r['band'],r['last'],r['estimate'],r['official'],flush=True)
 return r
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge',headless=True)
 page=browser.new_page(viewport=dict(width=390,height=844))
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 if '--live' in sys.argv or '--real' in sys.argv:
  if '--live' not in sys.argv:
   def assets(r):
    name=r.request.url.split('?')[0].removeprefix(BASE+'/')
    if name in ('','p0.css','p0-live.js'):r.fulfill(path=str(SITE/(name or 'index.html')),content_type={'':'text/html; charset=utf-8','p0.css':'text/css; charset=utf-8','p0-live.js':'application/javascript; charset=utf-8'}[name])
    else:r.continue_()
   page.route(BASE+'/**',assets)
  page.goto(BASE+'/',wait_until='domcontentloaded')
  page.wait_for_function("document.querySelector('#current-level').textContent.includes(' m')")
  for w in (320,360,375,390,414,768,1440):validate(page,w)
 else:
  state=dict(cm=187,invalid=False,stale=False)
  def route(r):
   name=r.request.url.split('?')[0].removeprefix(BASE+'/')
   if name in ('','p0.css','p0-live.js'):r.fulfill(path=str(SITE/(name or 'index.html')),content_type={'':'text/html; charset=utf-8','p0.css':'text/css; charset=utf-8','p0-live.js':'application/javascript; charset=utf-8'}[name])
   elif name=='api/snapshot':r.fulfill(json=fixture(**state))
   elif name=='api/history':r.fulfill(json=history(int(r.request.url.split('hours=')[-1]),state['cm']))
   elif name=='api/stations':r.fulfill(json=dict(schema='nivel-rdgv.stations.v1',source='SGB/SACE',source_url=SRC,stations=[]))
   else:r.abort()
  page.route(BASE+'/**',route)
  page.goto(BASE+'/',wait_until='domcontentloaded')
  page.wait_for_function("document.querySelector('#current-level').textContent.includes(' m')")
  for cm in (187,307,308,338,360,378,386):
   state.update(cm=cm)
   with page.expect_response(lambda r:r.url.endswith('/api/snapshot')):
    page.locator('#refresh').click()
   page.wait_for_function("(value)=>document.querySelector('#current-level').textContent===value",arg=f'{cm/100:.2f}'.replace('.',',')+' m')
   for w in (320,375,390,430,768,1440):validate(page,w,cm,'fixture')
  state.update(cm=360,stale=True)
  with page.expect_response(lambda r:r.url.endswith('/api/snapshot')):
   page.locator('#refresh').click()
  page.wait_for_function("document.querySelector('#status-pill').textContent==='Leitura antiga'")
  validate(page,390,360,'fixture')
  state.update(invalid=True)
  with page.expect_response(lambda r:r.url.endswith('/api/snapshot')):
   page.locator('#refresh').click()
  page.wait_for_function("document.querySelector('#status-pill').textContent==='Sem leitura'")
  assert page.locator('.hero').get_attribute('data-band') is None
  assert 'indisponível' in page.locator('#reference-band').inner_text()
 assert not errors,errors
 browser.close()
 print('REFERENCE_BANDS_BROWSER_PASS',flush=True)
