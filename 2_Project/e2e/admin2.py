"""Staff accounts and product photos through the real UI. API + web must be running on fresh data."""
import re, sys, io
from PIL import Image
from playwright.sync_api import sync_playwright, expect
WEB='http://localhost:5173'; fails=[]; N=0
def step(name):
    def d(fn):
        global N; N+=1
        try: fn(); print('PASS ', name)
        except Exception as e: fails.append(name); print('FAIL ', name, '|', str(e).splitlines()[0][:160])
    return d
def signin(pg, email, pw):
    pg.goto(WEB+'/admin/login'); pg.get_by_label('Email',exact=True).fill(email); pg.get_by_label('Password',exact=True).fill(pw); pg.get_by_role('button',name='Sign in').click()
buf=io.BytesIO(); Image.new('RGB',(600,750),(120,60,30)).save(buf,'PNG'); open('/tmp/dawlx-test.png','wb').write(buf.getvalue())
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1360,'height':900}); pg.set_default_timeout(8000)
    signin(pg,'admin@dawlx.test','ChangeMe123!'); pg.wait_for_url(re.compile('/admin$'))
    @step('admin sees Staff and Products in the sidebar')
    def _(): expect(pg.get_by_role('link',name='Staff')).to_be_visible(); expect(pg.get_by_role('link',name='Products')).to_be_visible()
    @step('admin adds a sales user; short password is refused')
    def _():
        pg.goto(WEB+'/admin/staff'); pg.get_by_label('Name').fill('Ayesha Khan'); pg.get_by_label('Email').fill('ayesha@dawlx.test'); pg.get_by_label(re.compile('Password')).fill('short')
        pg.get_by_role('button',name='Add',exact=True).click(); assert pg.get_by_label(re.compile('Password')).evaluate('e=>!e.validity.valid')
        pg.get_by_label(re.compile('Password')).fill('long enough pw 1'); pg.get_by_role('button',name='Add',exact=True).click(); expect(pg.get_by_text('Staff member added.')).to_be_visible(); expect(pg.get_by_text('ayesha@dawlx.test')).to_be_visible()
    @step('admin uploads a product photo; it shows in the admin table')
    def _():
        pg.goto(WEB+'/admin/products'); pg.get_by_label('Upload photo for Suede Trucker Jacket').set_input_files('/tmp/dawlx-test.png'); pg.wait_for_timeout(800)
        assert pg.locator('tr:has-text("Zip Hoodie") img').count()==0; assert pg.locator('tr:has-text("Suede Trucker Jacket") img').count()>=2
    @step('text file renamed .png is refused by the page')
    def _():
        open('/tmp/fake.png','w').write('hello'*30); pg.get_by_label('Upload photo for Everyday Tee').set_input_files({'name':'fake.png','mimeType':'image/png','buffer':b'hello'*30}); pg.wait_for_timeout(800)
        expect(pg.get_by_role('alert')).to_contain_text('not a JPEG'); 
    @step('storefront quick view shows the uploaded photo as a gallery')
    def _():
        pg.goto(WEB); pg.get_by_role('button',name='No thanks').click(); pg.get_by_role('button',name='View Suede Trucker Jacket',exact=True).click()
        expect(pg.locator('.qv-thumbs button')).to_have_count(2); pg.get_by_role('button',name='Photo 2').click(); expect(pg.locator('.qv-art img.pa-img')).to_have_attribute('src',re.compile('/api/products/files/'))
    pg.goto(WEB+'/admin'); pg.get_by_role('button',name='Sign out').click()
    signin(pg,'ayesha@dawlx.test','long enough pw 1'); pg.wait_for_url(re.compile('/admin$'))
    @step('sales user: no Staff or Products links, Staff page refuses')
    def _():
        expect(pg.get_by_role('link',name='Leads')).to_be_visible(); expect(pg.get_by_role('link',name='Staff')).to_have_count(0); expect(pg.get_by_role('link',name='Products')).to_have_count(0)
        pg.goto(WEB+'/admin/staff'); expect(pg.get_by_text('Only admins can manage staff')).to_be_visible()
    @step('sales user can open Leads and the Sales dashboard')
    def _():
        pg.goto(WEB+'/admin/leads'); expect(pg.get_by_role('heading',name='Leads')).to_be_visible(); pg.goto(WEB+'/admin/sales'); expect(pg.get_by_role('heading',name='Sales dashboard')).to_be_visible()
    pg.goto(WEB+'/admin'); pg.get_by_role('button',name='Sign out').click(); signin(pg,'admin@dawlx.test','ChangeMe123!'); pg.wait_for_url(re.compile('/admin$'))
    @step('admin disables the user; they can no longer sign in')
    def _():
        pg.goto(WEB+'/admin/staff'); pg.locator('tr:has-text("Ayesha Khan")').get_by_role('button',name='Disable').click(); expect(pg.get_by_text('Disabled.',exact=True)).to_be_visible()
        pg.get_by_role('button',name='Sign out').click(); signin(pg,'ayesha@dawlx.test','long enough pw 1'); expect(pg.get_by_text('Incorrect email or password')).to_be_visible()
    b.close()
print(f'\n{N-len(fails)}/{N} passed'); sys.exit(1 if fails else 0)
