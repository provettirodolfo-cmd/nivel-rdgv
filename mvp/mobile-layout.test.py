"""Browser acceptance using real production API and local candidate assets (or deployed assets)."""
import sys, re
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE='https://nivel-rdgv-dashboard.nivel-rdgv.workers.dev'
SITE=Path(__file__).parent/'site'
def verify(page,w):
 page.set_viewport_size({'width':w,'height':844})
 page.wait_for_function("document.querySelectorAll('.chart-saae.chart-axis-value').length>=3 && document.querySelector('#history-chart svg').viewBox.baseVal.width===document.querySelector('#history-chart').clientWidth")
 page.wait_for_function("document.querySelector('.history').parentElement.classList.contains(innerWidth<=690?'left':'right')")
 result=page.evaluate("""() => {
 const q=s=>document.querySelector(s),r=s=>q(s).getBoundingClientRect(),style=s=>getComputedStyle(q(s)), vals=s=>[...document.querySelectorAll(s)].map(e=>Number(e.textContent.replace(',','.')));
 const c=vals('.chart-cprm.chart-axis-value'), a=vals('.chart-saae.chart-axis-value');
 const graph=q('#history-chart svg'), polylines=[...graph.querySelectorAll('[data-curve-band]')];
 const ticks=[...graph.querySelectorAll('.chart-time-tick')], boxes=ticks.map(e=>e.getBoundingClientRect()), svgBox=graph.getBoundingClientRect();
 const axisFit=boxes.length>=2&&boxes.every((b,i)=>b.left>=svgBox.left-0.5&&b.right<=svgBox.right+0.5&&b.bottom<=svgBox.bottom+0.5&&(!i||b.left>=boxes[i-1].right+4));
 const stacked=ticks.every(e=>e.querySelectorAll('tspan').length===2&&e.children[0].textContent.match(/^\d{2}\/\d{2}$/)&&e.children[1].textContent.match(/^\d{2}:\d{2}$/));
 return {thin:polylines.every(e=>parseFloat(getComputedStyle(e).strokeWidth)===1.2)&&[...graph.querySelectorAll('circle')].every(e=>Number(e.getAttribute('r'))<=(graph.querySelectorAll('circle').length>200?0.55:1.5)),axisFit,stacked,ticks:ticks.map(e=>e.textContent),width:innerWidth,scroll:document.documentElement.scrollWidth, order:q('.hero').nextElementSibling===q('.history'), hidden:style('.ref').display==='none', reference:!!q('#sgb-reference'),size1:style('#current-level').fontSize,size2:style('#reference-saae-level').fontSize, colors:['.other-level span','.other-level b','.other-level small'].map(s=>style(s).color), fit:r('#current-level').right<=r('.other-level').left && r('.other-level b').right<=r('.hero').right, noOverlap:r('.hero-bottom').bottom<=r('.hero-metadata').top, axes:c.map((x,i)=>Math.round((x-a[i])*100)), yAligned:[...graph.querySelectorAll('.chart-cprm.chart-axis-value')].every((e,i)=>e.getAttribute('y')===graph.querySelectorAll('.chart-saae.chart-axis-value')[i].getAttribute('y')), single:polylines.length>0&&polylines.every(e=>['normal','attention','alert','flood'].includes(e.dataset.curveBand)), points:graph.querySelectorAll('circle').length, period:q('[data-period][aria-pressed=true]').dataset.period, hero:q('#current-level').textContent, saae:q('#reference-saae-level').textContent};
 }""")
 assert result['reference'] and result['scroll']==w and result['axisFit'] and result['thin'],result
 if w<=690: assert result['stacked'],result
 assert len(result['axes'])>=3 and all(v==123 for v in result['axes']) and result['yAligned'] and result['single'],result
 if w<=690:
  assert result['order'] and result['hidden'] and result['size1']==result['size2'] and len(set(result['colors']))==1 and result['fit'] and result['noOverlap'],result
 else:
  assert not result['order'] and not result['hidden'],result
 print(result,flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='msedge',headless=True)
 try:
  page=browser.new_page(viewport={'width':390,'height':844})
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  if '--live' not in sys.argv:
   def route(r):
    name=r.request.url.split('?')[0].removeprefix(BASE+'/')
    if name in ('','p0.css','p0-live.js'):
     f=SITE/(name or 'index.html')
     r.fulfill(path=str(f),content_type={'':'text/html; charset=utf-8','p0.css':'text/css; charset=utf-8','p0-live.js':'application/javascript; charset=utf-8'}[name])
    else:r.continue_()
   page.route(BASE+'/**',route)
  page.goto(BASE+'/',wait_until='domcontentloaded')
  page.wait_for_function("document.querySelector('#current-level').textContent.includes(' m')")
  for width in (320,360,375,390,393,414,430,768,1440,390):verify(page,width)
  for label in ('24 h','48 h','7 dias','30 dias'):
   with page.expect_response(lambda r:'/api/history?' in r.url and r.ok):
    page.locator('[data-period]').filter(has_text=re.compile('^'+label+'$')).click()
   verify(page,390)
  assert not errors,errors
  print('BROWSER_ACCEPTANCE_PASS',flush=True)
 finally:browser.close()
