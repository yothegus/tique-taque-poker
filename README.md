# Tique-Taque Poker — versão com mesas online

Jogo de cartas que mistura pôquer e jogo da velha, com partidas de 2 ou 4 jogadores (individual ou em duplas), contra o computador ou online com quem tiver o link da mesa. Ninguém precisa de conta: cada pessoa só digita um nome.

Roda no Cloudflare, no plano gratuito: a página e os sons são arquivos estáticos, e cada mesa online é um *Durable Object* (uma pequena sala no servidor que guarda a partida, confere as jogadas e joga pelos computadores).

## O que tem aqui

| Pasta ou arquivo | Para que serve |
| --- | --- |
| `public/index.html` | A página do jogo (a mesma publicada no Claude). As regras ficam entre `// ==MOTOR==` e `// ==FIM MOTOR==`. |
| `public/sons/` | Os sons do jogo. |
| `src/worker.js` | Porta de entrada: `/api/mesa/<código>` abre a mesa; o resto é a página. |
| `src/mesa.js` | O servidor de cada mesa: lugares, vez, computador, quedas, revanche. |
| `src/motor.js` | Cópia das regras, gerada a partir da página por `scripts/extrair-motor.mjs`. Não edite à mão. |
| `wrangler.jsonc` | Configuração do Cloudflare. |
| `test/` | Testes da mesa (`npm test`) e um teste com navegadores de verdade (`node test/rodar-e2e.mjs`, precisa de Python com Playwright). |

## Publicar sem linha de comando (GitHub + Cloudflare)

1. **GitHub:** crie uma conta grátis em github.com, depois um repositório novo (pode ser privado), por exemplo `tique-taque-poker`.
2. Na página do repositório, clique em **Add file → Upload files** e arraste **o conteúdo** desta pasta (os arquivos e as pastas `public`, `src`, `scripts` e `test`, não a pasta de fora). Clique em **Commit changes**.
3. **Cloudflare:** crie uma conta grátis em dash.cloudflare.com (plano Free).
4. No painel, abra **Workers & Pages → Create application → GitHub**, autorize o acesso, escolha o repositório e clique em **Save and Deploy**. Deixe o comando de publicação padrão (`npx wrangler deploy`).
5. No fim, o Cloudflare mostra o endereço do jogo, algo como `https://tique-taque-poker.SEU-NOME.workers.dev`. É esse o link para mandar aos amigos.

Daqui para a frente, cada arquivo trocado no GitHub publica uma nova versão sozinho.

## Publicar pelo computador (alternativa)

Precisa do Node.js 20 ou mais novo.

```bash
npm install
npx wrangler login     # abre o navegador para entrar na conta do Cloudflare
npm run deploy
```

Para jogar no seu computador antes de publicar: `npm run dev` e abra http://localhost:8787.

## Como se joga online

- Na tela inicial, escolha 2 ou 4 jogadores (e, com 4, individual ou duplas) e clique em **Jogar online**. Digite seu nome e mande o link que aparece.
- Quem abre o link digita o nome e senta num lugar livre. Na sala dá para trocar de lugar ("Sentar aqui") e, em duplas, escolher o parceiro.
- O anfitrião pode mudar o tipo de partida, tirar alguém e começar. Lugares sem pessoa ficam com o computador.
- Se alguém cai ou fecha a página, tem 25 segundos para voltar; depois o computador joga no lugar até a pessoa voltar, e ela retoma o lugar ao abrir o link de novo.
- Quem chega com a partida em andamento assume o lugar de um computador, se houver.
- Se o anfitrião sai, outra pessoa da mesa vira anfitrião. Uma mesa vazia é apagada depois de 2 horas.

## Custos

No plano gratuito do Cloudflare:

- Arquivos estáticos (a página e os sons): grátis e sem limite.
- Durable Objects: até 100 mil requisições e 13 mil GB-s de processamento por dia. As mesas usam WebSockets com hibernação, então uma mesa parada não gasta processamento. Para um grupo de amigos, sobra muito.
- Publicações automáticas pelo GitHub: até 3.000 minutos de build por mês.

Se algum limite diário estourar, as mesas param até o dia seguinte (00:00 UTC); nada é cobrado sem você mudar de plano.

## Mudar o jogo

Edite `public/index.html`. As regras são copiadas para o servidor automaticamente a cada publicação (`npm run build` faz isso à mão). Depois de mudar regras, rode `npm test`.
