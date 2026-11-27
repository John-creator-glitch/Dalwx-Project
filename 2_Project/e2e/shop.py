"""Storefront: categories, filter/search/sort, quick view, enquiry list, prefilled enquiry, mobile. API + web must be running."""
import re, sys, json, urllib.request
from playwright.sync_api import sync_playwright, expect
WEB='http://localhost:5173'; API='http://localhost:4000'; fails=[]; N=0
def step(name):
    def d(fn):
        global N; N+=1
        try: fn(); print('PASS ', name)
        except Exception as e: fails.append(name); print('FAIL ', name, '|', str(e).splitlines()[0][:160])
    return d
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}); pg.set_default_timeout(8000)
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(WEB); pg.get_by_role('button',name='No thanks').click()
    @step('home: video hero, headline, 5 category tiles, 10 products')
    def _():
        expect(pg.locator('.hero-film video')).to_be_visible(); expect(pg.get_by_role('heading',level=1)).to_contain_text('worn hard')
        assert pg.locator('.tile').count()==5; assert pg.locator('.pcard').count()==10
    @step('category tile filters the collection')
    def _():
        pg.get_by_role('button',name=re.compile('^Jackets')).first.click(); pg.wait_for_timeout(500)
        assert pg.locator('.pcard').count()==2; expect(pg.locator('.lx-count')).to_have_text('2 pieces')
        pg.get_by_role('button',name=re.compile('^All')).click(); assert pg.locator('.pcard').count()==10
    @step('search and sort')
    def _():
        pg.get_by_role('searchbox').fill('denim'); pg.wait_for_timeout(200); assert pg.locator('.pcard').count()>=1
        pg.get_by_role('searchbox').fill('zzzz'); expect(pg.get_by_text('No pieces match')).to_be_visible(); pg.get_by_role('button',name='Clear filters').click()
        pg.locator('.lx-sort select').select_option('price-asc'); first=pg.locator('.pcard-price').first.inner_text(); assert first=='$9.00', first
        pg.locator('.lx-sort select').select_option('featured')
    @step('quick view: needs a size, then adds to the enquiry list')
    def _():
        pg.get_by_role('button',name='View Suede Trucker Jacket',exact=True).click(); dlg=pg.locator('dialog.qv'); expect(dlg).to_be_visible()
        add=dlg.get_by_role('button',name='Add to bucket'); expect(add).to_be_disabled(); dlg.get_by_role('button',name='M',exact=True).click(); expect(add).to_be_enabled(); add.click()
        expect(dlg.get_by_text('On your list')).to_be_visible(); pg.keyboard.press('Escape'); expect(dlg).to_be_hidden()
        expect(pg.get_by_role('button',name=re.compile('In bucket, 1'))).to_be_visible()
    @step('quick-add from a card, then the list drawer shows both')
    def _():
        pg.get_by_role('button',name='Add Everyday Tee to bucket').click(force=True); pg.get_by_role('button',name=re.compile('In bucket, 2')).click()
        d=pg.locator('dialog.drawer'); expect(d).to_be_visible(); expect(d.get_by_text('Suede Trucker Jacket')).to_be_visible(); expect(d.get_by_text('Size M')).to_be_visible()
    @step('send the list: form opens prefilled, submit creates a lead with those pieces')
    def _():
        pg.get_by_role('button',name=re.compile('Send enquiry for 2')).click(); pg.wait_for_timeout(900)
        msg=pg.get_by_label('Message').input_value(); assert 'Suede Trucker Jacket (size M)' in msg and 'Everyday Tee' in msg, msg
        pg.get_by_label('Your name').fill('Shop Test'); pg.get_by_label('Email',exact=True).fill('shop.test@example.com')
        pg.get_by_label('I agree to be contacted').check(); pg.get_by_role('button',name='Send enquiry').click(); pg.get_by_text('we have your enquiry').wait_for()
        tok=json.load(urllib.request.urlopen(urllib.request.Request(API+'/api/auth/login',data=json.dumps({'email':'admin@dawlx.test','password':'ChangeMe123!'}).encode(),headers={'content-type':'application/json'})))['data']['token']
        leads=json.load(urllib.request.urlopen(urllib.request.Request(API+'/api/leads?search=shop.test',headers={'authorization':'Bearer '+tok})))['data']
        assert leads and 'Suede Trucker Jacket' in leads[0]['message'] and leads[0]['consent']['processing'] is True, leads
    @step('lookbook, wholesale steps and footer links present')
    def _():
        assert pg.locator('.lb-strip img').count()==4; assert pg.locator('.ws-steps li').count()==3; expect(pg.get_by_role('link',name='Privacy notice')).to_be_visible()
    @step('/shop redirects to the collection; product page still works')
    def _():
        pg.goto(WEB+'/shop'); pg.wait_for_url(re.compile(r'/#shop')); pid=json.load(urllib.request.urlopen(API+'/api/products'))['data'][0]['id']
        pg.goto(f'{WEB}/shop/{pid}'); expect(pg.get_by_text('Minimum order')).to_be_visible()
    m=b.new_page(viewport={'width':390,'height':844}); m.goto(WEB); m.get_by_role('button',name='No thanks').click()
    @step('mobile: no sideways scroll, menu opens, grid is 2 columns')
    def _():
        assert not m.evaluate('document.documentElement.scrollWidth>innerWidth'); m.get_by_role('button',name='Open menu').click(); expect(m.get_by_role('link',name='Wholesale').first).to_be_visible()
        m.get_by_role('link',name='Shop',exact=True).click(); m.wait_for_timeout(600)
        cols=m.evaluate("getComputedStyle(document.querySelector('.lx-grid')).gridTemplateColumns.split(' ').length"); assert cols==2, cols
    r=b.new_context(reduced_motion='reduce',viewport={'width':1200,'height':800}).new_page(); r.goto(WEB)
    @step('reduced motion: hero video not auto-played, statement fully visible')
    def _():
        r.wait_for_timeout(800); assert r.evaluate("document.querySelector('.hero-film video').paused"); assert r.locator('.statement span.lit').count()==r.locator('.statement span').count()
    @step('no page errors')
    def _(): assert not errs, errs
    b.close()
print(f'\n{N-len(fails)}/{N} passed'); sys.exit(1 if fails else 0)
