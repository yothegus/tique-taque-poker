import asyncio, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        A = await (await b.new_context(viewport={'width':1280,'height':720})).new_page()
        await A.goto(BASE); await A.click('#lugares [data-a=njog][data-v="4"]'); await A.click('#lugares [data-a=online]')
        await A.fill('#iNome','Ana'); await A.click('#fNome button[type=submit]'); await A.wait_for_selector('#iLink')
        link = await A.input_value('#iLink')
        B = await (await b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,color_scheme='dark')).new_page()
        await B.goto(link); await B.fill('#iNome','Beto'); await B.click('#fNome button[type=submit]'); await B.wait_for_selector('.lugares-sala')
        await asyncio.sleep(1.5); await A.screenshot(path='/tmp/cf2-sala-ana.png'); await B.screenshot(path='/tmp/cf2-sala-beto.png', full_page=True)
        await b.close()
asyncio.run(main())
