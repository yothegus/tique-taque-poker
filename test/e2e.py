# Teste de ponta a ponta: três navegadores separados jogam uma mesa de 4 em duplas no servidor local (wrangler dev).
import asyncio, sys, json
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8787/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--disable-background-timer-throttling', '--disable-renderer-backgrounding'])
        ctxs, pgs, errs = {}, {}, {}
        async def abrir(nome, url):
            c = await b.new_context(viewport={'width': 1280, 'height': 720}); ctxs[nome] = c
            pg = await c.new_page(); errs[nome] = []
            pg.on('pageerror', lambda e, n=nome: errs[n].append(str(e)))
            pg.on('console', lambda m, n=nome: m.type == 'error' and 'Failed to load resource' not in m.text and errs[n].append('console: ' + m.text))
            await pg.goto(url); pgs[nome] = pg; return pg
        A = await abrir('Ana', BASE)
        await A.click('#lugares [data-a=njog][data-v="4"]'); await A.click('#lugares [data-a=modo][data-v="duplas"]')
        await A.click('#lugares [data-a=online]')
        await A.fill('#iNome', 'Ana'); await A.click('#fNome button[type=submit]')
        await A.wait_for_selector('#iLink', timeout=10000)
        link = await A.input_value('#iLink'); print('link da mesa:', link)
        for nome in ('Beto', 'Caio'):
            pg = await abrir(nome, link)
            await pg.wait_for_selector('#iNome', timeout=10000); await pg.fill('#iNome', nome); await pg.click('#fNome button[type=submit]')
            await pg.wait_for_selector('.lugares-sala', timeout=10000)
        await asyncio.sleep(1.5)
        await A.screenshot(path='/tmp/cf-sala-ana.png'); await pgs['Beto'].screenshot(path='/tmp/cf-sala-beto.png')
        await A.click('[data-a=comecar]')
        await asyncio.sleep(12)
        await pgs['Beto'].screenshot(path='/tmp/cf-inicio-beto.png')
        total = 0; caiu = False; recarregou = False
        for passo in range(4000):
            vivos = [n for n in pgs if not pgs[n].is_closed()]
            sts = {}
            for n in vivos:
                try: sts[n] = await pgs[n].text_content('#status')
                except Exception: sts[n] = ''
            if all(s.startswith('Fim de jogo') for s in sts.values()): break
            agiu = False
            for n in vivos:
                pg = pgs[n]; st = sts[n]
                if not (st.startswith('Sua vez') or st.startswith('Roubado')): continue
                try:
                    slot = pg.locator('.monte > button:not([disabled]):not(.R):not(.J)').first
                    if not await slot.count():
                        slot = pg.locator('.monte > button.J:not([disabled])').first
                        if not await slot.count(): continue
                    await slot.click(timeout=1500); await asyncio.sleep(0.12)
                    cel = pg.locator('.jog.ae .vazia.alvo').first
                    if not await cel.count(): await pg.keyboard.press('Escape'); continue
                    await cel.click(timeout=1500); await asyncio.sleep(0.15)
                    if await pg.locator('[data-a="cor-ok"]').count(): await pg.click('[data-a="cor-ok"]', timeout=1500)
                except Exception: continue
                total += 1; agiu = True
                if total == 5 and not caiu:   # Caio fecha o navegador sem sair
                    await ctxs['Caio'].close(); caiu = True; print('Caio caiu no lance', total)
                if total == 8 and not recarregou:   # Beto recarrega a página no meio da partida
                    await pgs['Beto'].reload(); recarregou = True; print('Beto recarregou no lance', total)
            await asyncio.sleep(0.25 if agiu else 0.2)
        await asyncio.sleep(3)
        placares = {}
        for n in ('Ana', 'Beto'):
            placares[n] = await pgs[n].evaluate("()=>Object.fromEntries([...document.querySelectorAll('.jog')].map(j=>[j.dataset.p,j.querySelector('.placar').textContent]))")
            await pgs[n].screenshot(path=f'/tmp/cf-fim-{n}.png')
        print('placares iguais:', placares['Ana'] == placares['Beto'], placares)
        avisos = await A.evaluate("()=>[...document.querySelectorAll('#msgs .msg.sis')].map(x=>x.textContent)")
        print('avisos da Ana:', avisos)
        await asyncio.sleep(10)
        await A.screenshot(path='/tmp/cf-resumo-ana.png')
        for n in ('Ana', 'Beto'):
            try: await pgs[n].click('#rNovo', timeout=4000)
            except Exception as e: print('sem rNovo para', n)
        await asyncio.sleep(4)
        for n in ('Ana', 'Beto'): print('depois da revanche', n, '|', await pgs[n].text_content('#status'))
        print('erros:', {n: e[:4] for n, e in errs.items()})
        await b.close()
asyncio.run(main())
