// Sobe o servidor local (wrangler dev), roda o teste de navegador e desliga o servidor no fim.
import { spawn } from 'node:child_process';
const porta = 8787;
const srv = spawn('npx', ['wrangler', 'dev', '--port', String(porta), '--ip', '127.0.0.1', '--show-interactive-dev-session=false'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
let log = '';
const pronto = new Promise((ok, falha) => {
  const ver = d => { log += d; if (/Ready on/i.test(log)) ok(); };
  srv.stdout.on('data', ver); srv.stderr.on('data', ver);
  srv.on('exit', c => falha(new Error('wrangler saiu: ' + c + '\n' + log)));
  setTimeout(() => falha(new Error('wrangler não ficou pronto\n' + log)), 90000);
});
let codigo = 1;
try {
  await pronto;
  console.log('servidor local pronto');
  codigo = await new Promise(ok => { const t = spawn('python3', [process.argv[2]||'test/e2e.py', `http://127.0.0.1:${porta}/`], { stdio: 'inherit' }); t.on('exit', ok); });
} catch (e) { console.error(String(e).slice(0, 3000)); }
finally { try { process.kill(-srv.pid, 'SIGTERM'); } catch {} await new Promise(r => setTimeout(r, 1500)); try { process.kill(-srv.pid, 'SIGKILL'); } catch {} }
const erros = log.split('\n').filter(l => /error|exception/i.test(l) && !/sourcemap/i.test(l)).slice(0, 15);
if (erros.length) console.log('linhas de erro do servidor:\n' + erros.join('\n'));
process.exit(codigo);
