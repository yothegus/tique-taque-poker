// Copia as regras do jogo (entre // ==MOTOR== e // ==FIM MOTOR== em public/index.html) para src/motor.js,
// para que a página e o servidor usem exatamente o mesmo código.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(raiz, 'public', 'index.html'), 'utf8');
const ini = html.indexOf('// ==MOTOR=='), fim = html.indexOf('// ==FIM MOTOR==');
if (ini < 0 || fim < 0) throw new Error('Marcadores do motor não encontrados em public/index.html');
const nomes = ['R', 'S', 'PTS', 'NOMES', 'LINHAS', 'IDS', 'avaliar', 'pontuar', 'cheia', 'adversarios', 'parceiro', 'seguinte', 'novoJogo', 'aplicar', 'resultado', 'escolher'];
const codigo = '// Gerado por scripts/extrair-motor.mjs a partir de public/index.html. Não edite aqui.\n'
  + html.slice(ini, fim) + '// ==FIM MOTOR==\nexport { ' + nomes.join(', ') + ' };\n';
writeFileSync(join(raiz, 'src', 'motor.js'), codigo);
console.log('src/motor.js atualizado (' + codigo.length + ' bytes)');
