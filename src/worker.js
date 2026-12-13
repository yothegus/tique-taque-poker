// Porta de entrada: /api/mesa/<código> abre a conexão ao vivo com a mesa; o resto são os arquivos da página.
export { Mesa } from './mesa.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/api\/mesa\/([a-z0-9]{4,12})$/);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Esperado WebSocket', { status: 426 });
      return env.MESA.get(env.MESA.idFromName(m[1])).fetch(req);
    }
    if (url.pathname.startsWith('/api/')) return new Response('Não encontrado', { status: 404 });
    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Não encontrado', { status: 404 });
  },
};
