import { WorkerEntrypoint } from 'cloudflare:workers';
import { ingest } from './staging.mjs';
import snapshot from './snapshot.v1.json' with { type: 'json' };

export default {
  fetch(request) {
    const headers = { 'Cache-Control': 'no-store' };
    if (new URL(request.url).pathname !== '/snapshot.v1.json') {
      return new Response(null, { status: 404, headers });
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET, HEAD' } });
    }
    headers['Content-Type'] = 'application/json; charset=utf-8';
    return new Response(request.method === 'HEAD' ? null : JSON.stringify(snapshot), { headers });
  }
};

// Available to a private service binding. The HTTP handler exposes only the safe snapshot.
export class Staging extends WorkerEntrypoint {
  importTrial(capture, rows, rawEvidence) {
    return ingest(this.env.DB, capture, rows, rawEvidence);
  }
}
