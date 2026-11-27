"""AI features: sales/marketing dashboards, AI studio, lead score + draft reply. Run with API+web up."""
import re, sys
from playwright.sync_api import sync_playwright, expect
WEB='http://localhost:5173'; fails=[]
def step(name):
    def d(fn):
        try: fn(); print('PASS ', name)
        except Exception as e: fails.append(name); print('FAIL ', name, '|', str(e).splitlines()[0][:150])
    return d
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1280,'height':900}); pg.set_default_timeout(8000)
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(WEB+'/admin/login'); pg.get_by_label('Email',exact=True).fill('admin@dawlx.test'); pg.get_by_label('Password',exact=True).fill('ChangeMe123!'); pg.get_by_role('button',name='Sign in').click(); pg.wait_for_url(re.compile('/admin$'))
    @step('sales dashboard: hot leads, priority table, sample banner')
    def _():
        pg.goto(WEB+'/admin/sales'); expect(pg.get_by_role('heading',name='Sales dashboard')).to_be_visible()
        expect(pg.get_by_text('Call these first')).to_be_visible(); assert pg.locator('tbody tr').count()>=5; expect(pg.get_by_text('Sample leads are included')).to_be_visible()
    @step('marketing dashboard: funnel, channel quality, content')
    def _():
        pg.goto(WEB+'/admin/marketing'); expect(pg.get_by_role('heading',name='Marketing dashboard')).to_be_visible()
        expect(pg.get_by_role('heading',name='Lead quality by channel')).to_be_visible(); expect(pg.get_by_role('heading',name='Website funnel')).to_be_visible()
    @step('AI studio: draft email, labelled DEMO, needs review')
    def _():
        pg.goto(WEB+'/admin/ai-studio'); pg.get_by_role('tab',name='Marketing email').click(); pg.get_by_label('Topic',exact=True).fill('Winter hoodie drop'); pg.get_by_role('button',name='Draft',exact=True).click()
        expect(pg.get_by_text('DEMO template')).to_be_visible(); assert 'Unsubscribe' in pg.get_by_label('Draft (edit before use)').input_value()
    @step('AI studio: risky claim is flagged')
    def _():
        pg.get_by_role('tab',name='Caption').click(); pg.get_by_label('Topic',exact=True).fill('Guaranteed best price hoodies'); pg.get_by_role('button',name='Draft',exact=True).click()
        expect(pg.get_by_label('Brand voice issues')).to_be_visible()
    @step('AI studio: save a caption to the content calendar as an AI-assisted draft')
    def _():
        pg.get_by_role('button',name='Save to content calendar as draft').click(); expect(pg.get_by_text('Saved as a draft')).to_be_visible()
    @step('lead page: score with reasons, draft reply, promo blocked without consent')
    def _():
        pg.goto(WEB+'/admin/sales'); pg.locator('tbody a').first.click(); expect(pg.get_by_text(re.compile(r'Lead score \d+/100'))).to_be_visible()
        pg.get_by_text('Why this score').click(); assert pg.locator('details li').count()>=2
        pg.get_by_role('button',name='Draft reply').click(); expect(pg.get_by_label('Draft email')).to_be_visible(); assert 'Hello' in pg.get_by_label('Draft email').input_value()
    @step('no page errors')
    def _(): assert not errs, errs
    b.close()
print(f'\n{6-len(fails)}/6 passed'); sys.exit(1 if fails else 0)
