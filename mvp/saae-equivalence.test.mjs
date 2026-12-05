import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('./site/p0-live.js',import.meta.url),'utf8');
const html=readFileSync(new URL('./site/index.html',import.meta.url),'utf8');
const fn=source.match(/function refFor\(levelCm\)\{[\s\S]*?\n\}/)[0];
const ref=runInNewContext(source.match(/const SAAE_OFFSET_CM=.*?;/)[0]+source.match(/const saaeCm=.*?;/)[0]+fn+';refFor',{meters:cm=>`${(cm/100).toFixed(2)} m`});
// SACE GOES 56850000, 02/12/2026 05:15, 06:15, 08:15, 09:15, 11:15.
// Municipal app screenshots paired with official HTTP 200 DWR report.
// Response text SHA256 08de43420ae139be5d95c825fdca8a52f553326ccd0590de65285dce56b508f2.
test('five matched observations and unavailable input',()=>{
 for(const [cm,expected] of [[171,48],[167,44],[163,40],[163,40],[166,43]]){
  assert.equal(ref(cm).hero,`≈ ${(expected/100).toFixed(2)} m`);
  assert.equal(ref(cm).card,ref(cm).hero);
 }
 for(const v of [null,undefined,NaN,Infinity])assert.equal(ref(v).hero,'Sem estimativa');
 assert.match(ref(166).method,/1,23 m/);
 assert.match(html,/CPRM − 1,23 m/);
 assert.doesNotMatch(html,/CPRM − 1,44 m/);
});
