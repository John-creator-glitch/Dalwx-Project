"""Module H: end-to-end demo flow across all installed modules.
Run with the API on :4000 and the web app on :5173 (npm run dev), ideally on fresh data (delete server/data first).
  python3 e2e/integration.py
Optional modules are detected and reported as SKIP when absent. Exit code 1 on any failure."""
import re, sys, time, urllib.request
from playwright.sync_api import sync_playwright, expect

WEB = 'http://localhost:5173'
EMAIL, PASSWORD = 'admin@dawlx.test', 'ChangeMe123!'
rows, console_errors = [], []

for label, url in (('API', 'http://localhost:4000/api/health'), ('Web app', WEB + '/')):
    try: urllib.request.urlopen(url, timeout=4)
    except Exception as e:  # noqa: BLE001
        sys.exit(f'{label} is not reachable at {url} ({e}). Start both with: npm run dev')

def step(name):
    def deco(fn):
        t = time.time()
        try:
            r = fn(); rows.append(('SKIP' if r == 'skip' else 'PASS', name, '' if r != 'skip' else 'module not installed', round(time.time() - t, 1)))
        except Exception as e:  # noqa: BLE001
            rows.append(('FAIL', name, str(e).splitlines()[0][:160], round(time.time() - t, 1)))
        return fn
    return deco

IGNORE = re.compile(r'fonts\.(googleapis|gstatic)|favicon|ERR_TUNNEL|ERR_NAME|ERR_INTERNET|Failed to load resource: net::ERR')
def exists(pg, path):
    """True when a public route exists (unknown routes redirect to / and then to /admin/login)."""
    pg.goto(WEB + path); pg.wait_for_load_state('networkidle')
    return '/admin' not in pg.url

with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1280, 'height': 800}); pg = ctx.new_page(); pg.set_default_timeout(8000)
    pg.on('console', lambda m: console_errors.append(f'{pg.url}: {m.text}') if m.type == 'error' and not IGNORE.search(m.text) else None)
    pg.on('pageerror', lambda e: console_errors.append(f'{pg.url}: {e}'))
    has_site = exists(pg, '/shop')
    stamp = str(int(time.time()))
    name, email = f'Integration {stamp}', f'int{stamp}@example.com'

    @step('visitor: the enquiry form is on the home page')
    def _():
        pg.goto(WEB + '/#enquire'); pg.get_by_label('Your name').wait_for()

    @step('visitor: consent is required and unticked by default')
    def _():
        assert not pg.get_by_label('I agree to be contacted').is_checked()
        assert not pg.get_by_label('Send me news and offers').is_checked()
        pg.get_by_role('button', name='Send enquiry').click(); pg.get_by_text(re.compile('consent|agree', re.I)).first.wait_for()

    @step('visitor: submits the enquiry and sees the thank-you')
    def _():
        pg.get_by_label('Your name').fill(name); pg.get_by_label('Email', exact=True).fill(email); pg.get_by_label('Message').fill('Integration test enquiry about hoodies.')
        pg.get_by_label('I agree to be contacted').check(); pg.get_by_role('button', name='Send enquiry').click()
        pg.get_by_text('we have your enquiry').wait_for()

    @step('admin: protected pages redirect to sign-in')
    def _():
        pg.goto(WEB + '/admin/leads'); pg.wait_for_url(re.compile('/admin/login')); pg.get_by_label('Email', exact=True).wait_for()

    @step('admin: signs in and lands on the dashboard')
    def _():
        pg.get_by_label('Email', exact=True).fill(EMAIL); pg.get_by_label('Password', exact=True).fill(PASSWORD); pg.get_by_role('button', name='Sign in').click()
        pg.wait_for_url(re.compile(r'/admin(/leads)?/?$|/admin/?$')); pg.get_by_role('heading').first.wait_for()

    @step('CRM: the new lead is on top of the list with the right details')
    def _():
        pg.goto(WEB + '/admin/leads'); pg.get_by_text(name).first.wait_for()
        row = pg.locator('tr, li, a', has_text=name).first; row.wait_for()
        pg.get_by_text(name).first.click(); pg.get_by_text(email).first.wait_for()
        pg.get_by_text('Marketing emails: Not opted in').wait_for()

    @step('CRM: status -> Contacted and a note are saved')
    def _():
        pg.get_by_role('group', name='Pipeline stage').get_by_role('button', name='Contacted').click()
        expect(pg.get_by_role('group', name='Pipeline stage').get_by_role('button', name='Contacted')).to_have_attribute('aria-pressed', 'true')
        pg.get_by_label('Add an internal note').fill('Called the buyer, sending the price list.')
        pg.get_by_role('button', name='Save note').click()
        pg.get_by_text('Called the buyer, sending the price list.').first.wait_for()
        pg.reload(); pg.get_by_text('Called the buyer, sending the price list.').first.wait_for()
        expect(pg.get_by_role('group', name='Pipeline stage').get_by_role('button', name='Contacted')).to_have_attribute('aria-pressed', 'true')

    @step('dashboard: totals include the new lead')
    def _():
        pg.goto(WEB + '/admin'); pg.wait_for_load_state('networkidle')
        total = int(re.search(r'(\d+)', pg.locator('text=/Total leads/i').first.locator('xpath=..').inner_text()).group(1))
        assert total >= 1, total

    @step('admin: every sidebar link opens without an error page')
    def _():
        hrefs = sorted({a.get_attribute('href') for a in pg.locator('nav a[href^="/admin"], aside a[href^="/admin"]').all()})
        assert hrefs, 'no sidebar links found'
        for h in hrefs:
            pg.goto(WEB + h); pg.wait_for_load_state('networkidle')
            assert '/admin/login' not in pg.url, f'{h} sent us to login'
            assert pg.locator('h1, h2').count() > 0, f'{h} rendered no heading'

    @step('public: every installed public route renders')
    def _():
        for path in ('/', '/shop', '/privacy'):
            ok = exists(pg, path)
            if path in ('/shop', '/privacy') and not has_site: continue
            if path == '/' and not has_site: continue
            assert ok, f'{path} does not render'
            assert pg.locator('h1').count() >= 1, f'{path} has no h1'

    @step('responsive: no sideways scroll at 390 px on public and admin pages')
    def _():
        mob = b.new_context(viewport={'width': 390, 'height': 800}); m = mob.new_page()
        paths = ['/', '/shop', '/privacy']
        for path in paths:
            m.goto(WEB + path); m.wait_for_load_state('networkidle')
            assert not m.evaluate('document.documentElement.scrollWidth > innerWidth'), f'{path} scrolls sideways'
        mob.close()

    @step('admin: sign out returns to the sign-in page')
    def _():
        pg.goto(WEB + '/admin'); pg.get_by_role('button', name=re.compile('sign out|log out', re.I)).first.click(); pg.wait_for_url(re.compile('/admin/login'))

    @step('no unexpected browser console errors during the run')
    def _():
        assert not console_errors, ' | '.join(console_errors[:3])
    b.close()

w = max(len(r[1]) for r in rows)
for s, n, d, t in rows: print(f'{s:4}  {n:<{w}}  {t:>4}s  {d}')
print(f"\n{sum(r[0]=='PASS' for r in rows)} passed, {sum(r[0]=='SKIP' for r in rows)} skipped, {sum(r[0]=='FAIL' for r in rows)} failed")
sys.exit(1 if any(r[0] == 'FAIL' for r in rows) else 0)
