// Gerado por scripts/extrair-motor.mjs a partir de public/index.html. Não edite aqui.
// ==MOTOR== regras puras: o mesmo código pode ir para o servidor do projeto de código
const R=['A','2','3','4','5','6','7','8','9','10','J','Q','K'],S=['♠','♥','♦','♣'];
const SN={'♠':'espadas','♥':'copas','♦':'ouros','♣':'paus'};
const PTS={par:250,flush:400,parflush:650,seq:700,trinca:1000,trincaflush:1400,sf:1500,royal:2500};
const NOMES={par:'Par',flush:'Flush',parflush:'Par Flush',seq:'Straight',trinca:'Trinca',trincaflush:'Trinca Flush',sf:'Straight-Flush',royal:'Royal-Straight-Flush'};
const LINHAS=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const FREQ={coringa:.1,ladrao:.1};
// Lugares em sentido horário: p1 alto à esquerda, p2 alto à direita, p3 baixo à direita, p4 baixo à esquerda. Em duplas, p1+p3 e p2+p4.
const IDS=['p1','p2','p3','p4'];
const rv=r=>R.indexOf(r)+1;
const alto=c=>c.r==='A'?14:rv(c.r);
const cartaK=k=>({r:R[k%13],s:S[Math.floor(k/13)%4]});
function sortear(rng){const x=rng();if(x<FREQ.coringa)return'J';if(x<FREQ.coringa+FREQ.ladrao)return'R';return cartaK(Math.floor(rng()*52));}
function avaliar(l){const c=l.filter(Boolean);if(c.length<2)return null;
 const par=c.some((a,i)=>c.some((b,j)=>i!==j&&a.r===b.r));if(c.length<3)return par?'par':null;
 const[a,b,d]=c;const fl=a.s===b.s&&b.s===d.s;if(a.r===b.r&&b.r===d.r)return fl?'trincaflush':'trinca';
 const v=c.map(x=>rv(x.r)).sort((x,y)=>x-y);const seq=v[1]===v[0]+1&&v[2]===v[1]+1;const akq=v[0]===1&&v[1]===12&&v[2]===13;
 if(fl&&akq)return'royal';if(fl&&seq)return'sf';if(seq||akq)return'seq';if(fl)return par?'parflush':'flush';return par?'par':null;}
function pontuar(g){const maos=[];LINHAS.forEach((ix,l)=>{const t=avaliar(ix.map(i=>g[i]));if(t)maos.push({l,t,p:PTS[t]});});return{total:maos.reduce((s,m)=>s+m.p,0),maos};}
const vazias=g=>g.filter(x=>!x).length,cheia=g=>g.every(Boolean);
const parceiro=(G,p)=>G.duplas?G.jog[(G.jog.indexOf(p)+2)%4]:null;
const duplaDe=(G,p)=>G.duplas?(G.jog.indexOf(p)%2?'B':'A'):null;
const adversarios=(G,p)=>G.jog.filter(q=>q!==p&&q!==parceiro(G,p));
const podeRoubar=(G,p)=>G.grades[p].some(x=>!x)&&adversarios(G,p).some(q=>G.grades[q].some(Boolean));
function jogavel(G,p,i){const c=G.monte[i];if(!c)return false;return c==='R'?podeRoubar(G,p):G.grades[p].some(x=>!x);}
function marcar(G){for(const p of G.jog){const{maos}=pontuar(G.grades[p]);const ks=maos.map(m=>m.l+':'+m.t);
 const fica=G.ics[p].filter(k=>ks.includes(k));const novos=maos.filter(m=>!fica.includes(m.l+':'+m.t)).sort((a,b)=>a.p-b.p);
 for(const m of novos)fica.push(m.l+':'+m.t);G.ics[p]=fica;
 if(novos.length)G.rec[p]=novos[novos.length-1].l;else if(G.rec[p]>=0&&!maos.some(m=>m.l===G.rec[p]))G.rec[p]=-1;}}
// próximo jogador em sentido horário que ainda tem casa vazia (o próprio, se só ele tiver)
function seguinte(G,p){const n=G.jog.length,i=G.jog.indexOf(p);for(let k=1;k<=n;k++){const q=G.jog[(i+k)%n];if(!cheia(G.grades[q]))return q;}return p;}
function acertar(G,rng){for(let n=0;n<80;n++){
 if(G.jog.every(p=>cheia(G.grades[p]))){G.fase='fim';return G;}
 if(G.resta<=0||cheia(G.grades[G.vez])){const prox=seguinte(G,G.vez);G.vez=prox;G.resta=Math.min(1+G.deve[prox],vazias(G.grades[prox]));G.deve[prox]=0;}
 if(G.monte.some((_,i)=>jogavel(G,G.vez,i)))return G;
 G.monte=G.monte.map(c=>c==='R'?sortear(rng):c);}return G;}
// cfg: {n:2|4, duplas:boolean}
function novoJogo(rng,cfg){cfg=cfg||{};const jog=IDS.slice(0,cfg.n===4?4:2),duplas=jog.length===4&&!!cfg.duplas,por=f=>Object.fromEntries(jog.map(p=>[p,f(p)]));
 const G={id:Math.floor(rng()*2e9).toString(36),n:0,fase:'jogo',jog,duplas,grades:por(()=>Array(9).fill(null)),monte:[],vez:'p1',resta:1,deve:por(()=>0),ics:por(()=>[]),rec:por(()=>-1),ult:null,sorteio:[]};
 for(let i=0;i<5;i++)G.monte.push(sortear(rng));
 let vence=null;do{const r=por(()=>cartaK(Math.floor(rng()*52)));G.sorteio.push(r);const mx=Math.max(...jog.map(p=>alto(r[p]))),top=jog.filter(p=>alto(r[p])===mx);if(top.length===1)vence=top[0];}
 while(!vence&&G.sorteio.length<8);
 G.vez=vence||jog[0];return acertar(G,rng);}
const inteiro=(x,max)=>Number.isInteger(x)&&x>=0&&x<max;
function aplicar(G0,mv,rng){if(G0.fase!=='jogo')throw new Error('fim');const G=JSON.parse(JSON.stringify(G0));
 const eu=G.vez,g=G.grades[eu];if(!mv||!inteiro(mv.slot,5))throw new Error('posição');const c=G.monte[mv.slot];if(!c)throw new Error('vazio');
 if(mv.t==='place'){if(c==='R'||!inteiro(mv.cell,9)||g[mv.cell])throw new Error('casa');
  if(c==='J'){const a=mv.as;if(!a||!R.includes(a.r)||!S.includes(a.s))throw new Error('coringa');g[mv.cell]={r:a.r,s:a.s,j:true};G.ult={p:eu,t:'coringa',cel:mv.cell,slot:mv.slot};}
  else{g[mv.cell]={r:c.r,s:c.s};G.ult={p:eu,t:'carta',cel:mv.cell,slot:mv.slot};}}
 else if(mv.t==='steal'){const adv=adversarios(G,eu),vit=mv.vit===undefined&&adv.length===1?adv[0]:mv.vit;
  if(c!=='R'||!adv.includes(vit))throw new Error('roubo');const v=G.grades[vit];
  if(!inteiro(mv.from,9)||!inteiro(mv.to,9)||!v[mv.from]||g[mv.to])throw new Error('roubo');
  g[mv.to]=v[mv.from];v[mv.from]=null;G.deve[vit]+=1;G.ult={p:eu,t:'roubo',v:vit,de:mv.from,cel:mv.to,slot:mv.slot};}
 else throw new Error('jogada');
 G.monte[mv.slot]=sortear(rng);G.resta-=1;G.n=(G.n||0)+1;marcar(G);return acertar(G,rng);}
// grupos: cada jogador sozinho, ou as duas duplas
const grupos=G=>G.duplas?[['p1','p3'],['p2','p4']]:G.jog.map(p=>[p]);
function resultado(G){const pts={},maos={};for(const p of G.jog){const r=pontuar(G.grades[p]);pts[p]=r.total;maos[p]=r.maos.length;}
 const gs=grupos(G),tot=gs.map(gp=>gp.reduce((s,p)=>s+pts[p],0)),mx=Math.max(...tot),top=gs.filter((_,i)=>tot[i]===mx),empate=top.length>1;
 return{pts,maos,duplas:G.duplas?{A:tot[0],B:tot[1]}:null,empate,vencedores:top.flat(),venc:empate?'empate':G.duplas?(top[0][0]==='p1'?'A':'B'):top[0][0],
  p1:pts.p1,p2:pts.p2,m1:maos.p1,m2:maos.p2};}
// computador
function potencial(g){let t=0;for(const ix of LINHAS){const c=ix.map(i=>g[i]).filter(Boolean);if(c.length!==2)continue;const[a,b]=c;
 if(a.r===b.r)t+=120;if(a.s===b.s)t+=60;const d=Math.abs(rv(a.r)-rv(b.r));if(d===1||d===2||d===11||d===12)t+=50;}return t;}
function simular(G,mv){const gr={},eu=G.vez;for(const p of G.jog)gr[p]=G.grades[p].slice();
 if(mv.t==='steal'){gr[eu][mv.to]=gr[mv.vit][mv.from];gr[mv.vit][mv.from]=null;}else gr[eu][mv.cell]=mv.as?{r:mv.as.r,s:mv.as.s,j:true}:G.monte[mv.slot];return gr;}
function melhorCoringa(G,cel){const g=G.grades[G.vez],b0=pontuar(g).total,p0=potencial(g);let best=null,bu=-1e9;
 for(const r of R)for(const s of S){const g2=g.slice();g2[cel]={r,s,j:true};const u=pontuar(g2).total-b0+.5*(potencial(g2)-p0);if(u>bu){bu=u;best={r,s};}}return best;}
function negar(G,op,c){const g=G.grades[op],b0=pontuar(g).total;let m=0;g.forEach((x,i)=>{if(x)return;const g2=g.slice();g2[i]=c;m=Math.max(m,pontuar(g2).total-b0);});return m;}
function jogadas(G){const eu=G.vez,adv=adversarios(G,eu),vz=[],out=[];G.grades[eu].forEach((x,i)=>{if(!x)vz.push(i);});
 G.monte.forEach((c,slot)=>{if(!c)return;if(c==='R'){if(podeRoubar(G,eu))for(const v of adv)G.grades[v].forEach((x,f)=>{if(x)for(const k of vz)out.push({t:'steal',slot,vit:v,from:f,to:k});});}
  else for(const k of vz)out.push({t:'place',slot,cell:k});});return out;}
function escolher(G,nivel,rng){const eu=G.vez,adv=adversarios(G,eu),b0=pontuar(G.grades[eu]).total,p0=potencial(G.grades[eu]),o0={};for(const q of adv)o0[q]=pontuar(G.grades[q]).total;
 const prox=seguinte(G,eu),alvoN=adv.includes(prox)?prox:adv[0];
 const lista=jogadas(G).map(mv=>{if(mv.t==='place'&&G.monte[mv.slot]==='J')mv.as=melhorCoringa(G,mv.cell);const gr=simular(G,mv);let u=pontuar(gr[eu]).total-b0;
  if(nivel==='dificil'){const c=G.monte[mv.slot];u+=(mv.t==='steal'?o0[mv.vit]-pontuar(gr[mv.vit]).total:0)+.5*(c&&c!=='R'&&c!=='J'&&alvoN?negar(G,alvoN,c):0)+.5*(potencial(gr[eu])-p0);}
  else u+=.3*(potencial(gr[eu])-p0);return{mv,u:u+rng()*.01};}).sort((a,b)=>b.u-a.u);
 if(!lista.length)return null;if(nivel==='facil'){const top=lista.slice(0,3);return top[Math.floor(rng()*top.length)].mv;}return lista[0].mv;}
// ==FIM MOTOR==
export { R, S, PTS, NOMES, LINHAS, IDS, avaliar, pontuar, cheia, adversarios, parceiro, seguinte, novoJogo, aplicar, resultado, escolher };
