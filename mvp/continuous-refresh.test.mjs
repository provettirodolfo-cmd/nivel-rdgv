import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SLOT_MS,slotAt,runSaceCycle} from './sace-cycle.mjs';

const read=relative=>readFileSync(new URL(relative,import.meta.url),'utf8');

test('cron e slot oficial: cinco minutos com idempotencia',async()=>{
 assert.equal(SLOT_MS,5*60*1000);
 assert.equal(slotAt(Date.parse('2026-11-19T12:14:59Z')),'2026-11-19T12:10:00.000Z');
 assert.equal(slotAt(Date.parse('2026-11-19T12:15:00Z')),'2026-11-19T12:15:00.000Z');
 assert.equal(slotAt(Date.parse('2026-11-19T12:19:59Z')),'2026-11-19T12:15:00.000Z');
 assert.match(read('./publish-dashboard.mjs'),/crons:\s*\['\*\/5 \* \* \* \*'\]/);
 const blocked=await runSaceCycle({COLLECTION_ENABLED:'false'});
 assert.equal(blocked.status,'HOLD');
 assert.equal(blocked.requests,0);
});

test('site e mapa: renovam automaticamente a API a cada minuto',()=>{
 const main=read('./site/p0-live.js');
 assert.match(main,/setInterval\(refresh,60\*1000\)/);
 assert.match(main,/document\.addEventListener\('visibilitychange'/);
 assert.match(main,/window\.addEventListener\('online',refresh\)/);
 assert.match(main,/window\.addEventListener\('focus',refresh\)/);
 assert.match(main,/fetch\(url,\{cache:'no-store'/);
 assert.match(main,/if\(!window\.__P0_OFFLINE\)/);
 const legacy=read('./site/app.js');
 assert.match(legacy,/setInterval\(refresh,ONE_MINUTE\)/);
 assert.match(legacy,/const ONE_MINUTE=60\*1000/);
 const metro=read('./site/estacoes.js');
 assert.match(metro,/setInterval\(refresh,60\*1000\)/);
});

test('cron altera agendamento, sem liberar publicacao do layout pela validacao',()=>{
 const config=JSON.parse(read('./wrangler.jsonc'));
 assert.deepEqual(config.triggers.crons,[]);
 assert.equal(config.vars.COLLECTION_ENABLED,'false');
 assert.equal(config.vars.DELIVERY_ENABLED,'false');
 assert.equal(config.vars.SUBSCRIPTIONS_ENABLED,'false');
});
