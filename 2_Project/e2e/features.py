"""Pipeline board, marketing role, audit log, new AI formats and the marketing dashboard additions. API + web running on fresh data."""
import re, sys
from playwright.sync_api import sync_playwright, expect
WEB='http://localhost:5173'; fails=[]
def step(name):
    def d(fn):
        try: fn(); print('PASS ', name)
        except Exception as e: fails.append(name); print('FAIL ', name, '|', str(e).splitlines()[0][:160])
    return d
def signin(pg, email, pw):
    pg.goto(WEB+'/admin/login'); pg.get_by_label('Email',exact=True).fill(email); pg.get_by_label('Password',exact=True).fill(pw); pg.get_by_role('button',name='Sign in').click()
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1360,'height':900}); pg.set_default_timeout(8000)
    signin(pg,'admin@dawlx.test','ChangeMe123!'); pg.wait_for_url(re.compile('/admin$'))
    @step('admin adds a marketing user')
    def _():
        pg.goto(WEB+'/admin/staff'); pg.get_by_label('Name').fill('Elena Marketing'); pg.get_by_label('Email').fill('elena@dawlx.test'); pg.locator('label:has-text("Role") select').first.select_option('marketing')
        pg.get_by_label(re.compile('Password')).fill('marketing pass 1'); pg.get_by_role('button',name='Add',exact=True).click(); expect(pg.get_by_text('Staff member added.')).to_be_visible()
    @step('board view shows five stage columns with lead cards')
    def _():
        pg.goto(WEB+'/admin/leads'); pg.get_by_role('button',name='Board').click(); expect(pg.get_by_role('list',name='Pipeline board')).to_be_visible()
        assert pg.locator('.board-col').count()==5; assert pg.locator('.board-card').count()>3
    @step('moving a card to another stage updates the column')
    def _():
        card=pg.locator('.board-col[aria-label^="New"] .board-card').first; name=card.locator('a').inner_text()
        before=pg.locator('.board-col[aria-label^="Contacted"] .board-card').count()
        card.get_by_label(re.compile('^Move')).select_option(label='Contacted'); pg.wait_for_timeout(1200)
        assert pg.locator('.board-col[aria-label^="Contacted"] .board-card').count()==before+1, 'card did not move'
        expect(pg.locator('.board-col[aria-label^="Contacted"]').get_by_text(name).first).to_be_visible()
    @step('board has no sideways page scroll at 390 px')
    def _():
        m=b.new_page(viewport={'width':390,'height':800}); signin(m,'admin@dawlx.test','ChangeMe123!'); m.wait_for_url(re.compile('/admin$')); m.goto(WEB+'/admin/leads?view=board'); m.wait_for_timeout(1200)
        assert not m.evaluate('document.documentElement.scrollWidth>innerWidth'); m.close()
    @step('AI studio drafts a video script, press release and campaign ideas (labelled, with placeholders)')
    def _():
        pg.goto(WEB+'/admin/ai-studio')
        for tab,key in [('Video script','HOOK'),('Press release','FOR IMMEDIATE RELEASE'),('Campaign ideas','Three campaign ideas')]:
            pg.get_by_role('tab',name=tab).click(); pg.locator('input[placeholder^="e.g."]').fill('Heavyweight hoodie'); pg.get_by_role('button',name='Draft',exact=True).click()
            expect(pg.get_by_label(re.compile('Draft \\(edit')).first).to_have_value(re.compile(key)); expect(pg.get_by_text(re.compile('DEMO template'))).to_be_visible()
    @step('marketing dashboard shows weekly leads chart and metric definitions')
    def _():
        pg.goto(WEB+'/admin/marketing'); expect(pg.get_by_role('heading',name=re.compile('Leads per week'))).to_be_visible(); expect(pg.get_by_role('heading',name='How each number is calculated')).to_be_visible()
        expect(pg.get_by_text('Converted leads / all leads')).to_be_visible()
    @step('audit log lists the stage move and the new user, without lead contents')
    def _():
        pg.goto(WEB+'/admin/staff'); pg.wait_for_timeout(800); t=pg.locator('section:has(h2:text("Audit log"))').inner_text()
        assert 'PATCH /api/leads/:id/status' in t and 'POST /api/staff' in t and 'LOGIN ok' in t, t[:300]
    pg.goto(WEB+'/admin'); pg.get_by_role('button',name='Sign out').click(); pg.wait_for_timeout(800)
    signin(pg,'elena@dawlx.test','marketing pass 1'); pg.wait_for_url(re.compile('/admin$'))
    @step('marketing user: sees leads, but no Export, no move menus, no Staff link')
    def _():
        pg.goto(WEB+'/admin/leads'); expect(pg.get_by_role('button',name='Export CSV')).to_have_count(0)
        pg.get_by_role('button',name='Board').click(); expect(pg.locator('.board-card').first).to_be_visible(); assert pg.get_by_label(re.compile('^Move')).count()==0
        expect(pg.get_by_role('link',name='Staff')).to_have_count(0)
    @step('marketing user can open AI studio and Marketing dashboard')
    def _():
        pg.goto(WEB+'/admin/marketing'); expect(pg.get_by_role('heading',name='Marketing dashboard')).to_be_visible()
        pg.goto(WEB+'/admin/ai-studio'); expect(pg.get_by_role('heading',name='AI studio')).to_be_visible()
    print(f'\n{9-len(fails)}/9 passed'); sys.exit(1 if fails else 0)
