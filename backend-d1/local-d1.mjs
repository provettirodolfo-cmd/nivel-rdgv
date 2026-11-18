import { Miniflare } from 'miniflare';

export function openLocal(persist, workerPath) {
  const compatibilityDate = '2026-07-30';
  const worker = {
    name: 'rdgv',
    compatibilityDate,
    modules: true,
    ...(workerPath ? { scriptPath: workerPath } : { script: 'export default {}' }),
    d1Databases: { DB: 'nivel-rdgv-p-b02-local' }
  };
  if (!workerPath) return new Miniflare({ ...worker, d1Persist: persist });

  // This caller exists exclusively in the emulator. It proves the private service binding.
  const caller = {
    name: 'trial-caller',
    compatibilityDate,
    modules: true,
    serviceBindings: { STAGING: { name: 'rdgv', entrypoint: 'Staging' } },
    script: `export default {
      async fetch(request, env) {
        const { capture, rows, raw } = await request.json();
        return Response.json(await env.STAGING.importTrial(capture, rows, Uint8Array.from(raw)));
      }
    }`
  };
  return new Miniflare({ workers: [worker, caller], d1Persist: persist });
}
