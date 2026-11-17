import subprocess, time, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', str(Path(__file__).resolve().parent.parent / 'pitch')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errs = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = b.new_page(viewport={'width': 412, 'height': 915})
        pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://localhost:8765/index.html')
        pg.screenshot(path='/tmp/pf1-ui-01_concierge.png')
        pg.click('#start'); pg.click('#next')
        pg.fill('#ask', 'How do you verify agent work?'); pg.click('button[type=submit]')
        pg.click('.ev >> nth=-1')
        print('open-evidence attr:', pg.get_attribute('body', 'data-open-evidence'))
        pg.screenshot(path='/tmp/pf1-ui-02_pitch.png', full_page=True)
        pg.click('#close-evidence')
        pg.fill('#ask', 'What revenue are you raising on?'); pg.click('button[type=submit]')
        print('floor after financial Q:', pg.get_attribute('body', 'data-floor'))
        pg.click('[data-set-layout=quadrants]')
        print('layout:', pg.get_attribute('body', 'data-layout'))
        pg.click('#interrupt')
        print('record:', pg.inner_text('#record')[:40])
        pg.screenshot(path='/tmp/pf1-ui-03_quadrants.png', full_page=True)
        b.close()
finally:
    srv.terminate()
print('errors:', errs)
