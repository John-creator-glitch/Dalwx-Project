import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Menu, ShoppingBag, X } from 'lucide-react';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import '@fontsource/cormorant-garamond/600.css';
import '@/site.css';
import '@/shop.css';
import ConsentBanner from '@/components/site/ConsentBanner';
import EnquiryForm, { type Intent } from '@/components/site/EnquiryForm';
import ProductStage from '@/components/site/stage/ProductStage';
import Collection from '@/components/shop/Collection';
import QuickView, { type Choice } from '@/components/shop/QuickView';
import EnquiryDrawer from '@/components/shop/EnquiryDrawer';
import HeroVideo from '@/components/shop/HeroVideo';
import Statement from '@/components/shop/Statement';
import ProductArt from '@/components/shop/ProductArt';
import { useLiveProducts } from '@/lib/liveProducts';
import { useEnquiryList, listMessage, itemCount, lineLabel } from '@/lib/enquiryList';
import { CATEGORY_LABEL, garmentKind, swatchOf, type LiveProduct } from '@/lib/types';
import { getConsent, openConsentSettings, track } from '@/lib/track';

const MARQUEE = ['Hoodies', 'Tees', 'Denim', 'Outerwear', 'Accessories', 'Retail and wholesale', 'Enquiries from any country'];
const STEPS = [
  ['Tell us what you need', 'Pieces, sizes or order size, and where it ships to.'],
  ['We reply by email', 'Price, delivery options, samples and minimums, within 2 working days.'],
  ['Confirm and produce', 'Agree details with a real person before anything is made or shipped.'],
];

export default function Home() {
  const { products, status, refresh } = useLiveProducts();
  const list = useEnquiryList();
  const stageProducts = products.filter((p) => garmentKind(p.category));
  const [intent, setIntent] = useState<Intent>({ type: 'retail', product: '', nonce: 0 });
  const [category, setCategory] = useState('');
  const [quick, setQuick] = useState<LiveProduct | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [sticky, setSticky] = useState(false);
  const heroCta = useRef<HTMLDivElement>(null);
  const formSec = useRef<HTMLElement>(null);
  const visible = useRef({ hero: true, form: false });
  const opener = useRef<HTMLElement | null>(null);

  const cats = useMemo(() => [...new Set(products.map((p) => p.category))], [products]);

  // One entry point for every enquiry button: record which one was used, preset the form, scroll to it.
  const openEnquiry = useCallback((type: Intent['type'], cta: string, product = '', message = '') => {
    track('cta_click', cta);
    setIntent((i) => ({ type, product, message, nonce: i.nonce + 1 }));
    setQuick(null); setDrawer(false); setMenu(false);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('enquire')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }, []);

  const addToList = (p: LiveProduct, pick: Choice = { qty: 1 }) => {
    list.add({ id: p.id, name: p.name, size: pick.size, color: pick.color, qty: pick.qty, price: p.price || undefined, currency: p.currency, image: p.images[0] });
    track('cta_click', 'list_add'); setDrawer(true);
  };
  // The card's "+ Bucket" button: pieces with a size or colour to choose open the quick view first, so we always ask.
  const quickAdd = (p: LiveProduct) => ((p.sizes?.length ?? 0) > 1 || (p.colors?.length ?? 0) > 1 ? openQuick(p) : addToList(p, { size: p.sizes?.[0], color: p.colors?.[0]?.name, qty: 1 }));
  const openQuick = (p: LiveProduct) => { opener.current = document.activeElement as HTMLElement; track('cta_click', 'quickview'); setQuick(p); };
  const closeQuick = () => { setQuick(null); opener.current?.focus?.(); };
  const pickCategory = (c: string) => { setCategory(c); document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.1 });
    document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [products, category]);

  useEffect(() => {
    document.title = 'DAWLX | Hoodies, tees, denim and outerwear: shop and wholesale enquiries';
    if (getConsent() === 'granted') track('page_view');
    const onConsent = () => { if (getConsent() === 'granted') track('page_view'); };
    window.addEventListener('dawlx:consent', onConsent);
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll(); window.addEventListener('scroll', onScroll, { passive: true });
    document.documentElement.classList.add('reveal-ready');
    const update = () => setSticky(!visible.current.hero && !visible.current.form);
    const io2 = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.target === heroCta.current) visible.current.hero = e.isIntersecting;
      if (e.target === formSec.current) visible.current.form = e.isIntersecting;
      update();
    }), { threshold: 0.1 });
    if (heroCta.current) io2.observe(heroCta.current);
    if (formSec.current) io2.observe(formSec.current);
    if (location.hash === '#enquire') document.getElementById('enquire')?.scrollIntoView();
    return () => { window.removeEventListener('dawlx:consent', onConsent); window.removeEventListener('scroll', onScroll); io2.disconnect(); document.documentElement.classList.remove('reveal-ready'); };
  }, []);

  const nav = [['#shop', 'Shop'], ['#showroom', 'Wardrobe'], ['#enquire', 'Contact']];

  return (
    <div className="site lux">
      <a className="skip" href="#main">Skip to content</a>
      <header className={scrolled || menu ? 'lx-header solid' : 'lx-header'}>
        <div className="lx-wrap lx-header-in">
          <a href="#top" className="lx-logo" aria-label="DAWLX home">DAWLX</a>
          <nav aria-label="Main" className={menu ? 'lx-nav open' : 'lx-nav'}>
            {nav.map(([h, l]) => <a key={h} href={h} onClick={() => setMenu(false)}>{l}</a>)}
          </nav>
          <div className="lx-actions">
            <button className="lx-list" onClick={() => { setDrawer(true); track('cta_click', 'list_open'); }} aria-label={`In bucket, ${itemCount(list.items)} ${itemCount(list.items) === 1 ? 'piece' : 'pieces'}`}>
              <ShoppingBag size={18} aria-hidden="true" /><span className="lx-list-t">In bucket</span>{list.items.length > 0 && <b>{itemCount(list.items)}</b>}
            </button>
            <button className="lx-burger" aria-expanded={menu} aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu((m) => !m)}>{menu ? <X size={22} /> : <Menu size={22} />}</button>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="hero" id="top">
          <div className="lx-wrap hero-grid">
            <div className="hero-copy">
              <p className="eyebrow light">DAWLX · Clothing</p>
              <h1><span>Made to be</span> <em>worn hard.</em></h1>
              <p className="lead">Hoodies, tees, denim and outerwear. Ask about a single piece or a full wholesale order. A real person replies.</p>
              <div className="hero-cta" ref={heroCta}>
                <a className="lx-btn lx-btn-light" href="#shop" onClick={() => track('cta_click', 'hero_shop')}>Shop the collection <ArrowRight size={16} aria-hidden="true" /></a>
                <button className="lx-btn lx-btn-ghost-light" onClick={() => openEnquiry('wholesale', 'hero_wholesale')}>Wholesale enquiry</button>
              </div>
            </div>
            <HeroVideo />
          </div>
          <div className="scroll-cue" aria-hidden="true">Scroll</div>
        </section>

        <div className="marquee" aria-hidden="true"><div className="marquee-track">{[...MARQUEE, ...MARQUEE, ...MARQUEE].map((t, i) => <span key={i}>{t}</span>)}</div></div>

        <section className="section statement-sec" aria-label="About DAWLX">
          <div className="lx-wrap"><Statement text="We make everyday clothing that is cut well, finished carefully and priced honestly. Buy one piece or order for your shop. Either way, you talk to a person, not a checkout." /></div>
        </section>

        {cats.length > 0 && (
          <section className="section tiles-sec" aria-labelledby="cat-h">
            <div className="lx-wrap">
              <div className="lx-head reveal"><p className="eyebrow">Shop by category</p><h2 id="cat-h">Start here</h2></div>
              <ul className="tiles">
                {cats.map((c, i) => {
                  const ps = products.filter((p) => p.category === c);
                  return (
                    <li key={c} className="reveal" style={{ transitionDelay: `${i * 60}ms` }}>
                      <button className="tile" onClick={() => pickCategory(c)} style={{ ['--tint' as string]: swatchOf(ps[0]) }} aria-label={`${CATEGORY_LABEL[c] ?? c}, ${ps.length} pieces`}>
                        <span className="tile-art"><ProductArt p={ps[0]} /></span>
                        <span className="tile-t"><b>{CATEGORY_LABEL[c] ?? c}</b><small>{ps.length} {ps.length === 1 ? 'piece' : 'pieces'}</small></span>
                        <ArrowUpRight className="tile-go" size={18} aria-hidden="true" />
                      </button>
                    </li>);
                })}
              </ul>
            </div>
          </section>
        )}

        <Collection products={products} status={status} category={category} setCategory={setCategory} onOpen={openQuick}
          onQuickAdd={quickAdd} onRetry={refresh} onEnquire={() => openEnquiry('retail', 'product')} />

        <ProductStage products={stageProducts} onEnquire={(p) => openEnquiry('retail', 'showroom', p.name)} />

        <section className="section lookbook" id="lookbook" aria-labelledby="lb-h">
          <div className="lx-wrap"><div className="lx-head reveal"><p className="eyebrow light">Lookbook</p><h2 id="lb-h">The details</h2></div></div>
          <div className="lb-strip" tabIndex={0} aria-label="Lookbook images, scroll sideways">
            {[
              ['https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1200&q=80', 'Editorial Campaign - Suede & Heavy Cotton', 'Outerwear'],
              ['https://images.unsplash.com/photo-1485230895905-ec40ba36b9bc?auto=format&fit=crop&w=1000&q=80', 'Textile texture & collar details', 'Silhouette'],
              ['https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&q=80', 'Bespoke tailoring in motion', 'Craftsmanship'],
              ['https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&w=1000&q=80', 'Studio lighting and profile fit', 'Fit'],
            ].map(([src, alt, cap]) => (
              <figure key={src}><img src={src} alt={alt} loading="lazy" /><figcaption>{cap}</figcaption></figure>))}
          </div>
          <p className="lx-wrap fine light">Sample photography for the demo. Replace with DAWLX product photos before launch.</p>
        </section>

        <section className="wholesale" id="wholesale" aria-labelledby="ws-h">
          <div className="lx-wrap ws-grid">
            <div className="reveal"><p className="eyebrow">For retailers</p><h2 id="ws-h">Wholesale, handled by people</h2>
              <p className="lead dark">Opening a shop or restocking one? Tell us the pieces, the quantity and the country. We reply with minimum order, lead time, samples and terms.</p>
              <button className="lx-btn lx-btn-solid" onClick={() => openEnquiry('wholesale', 'wholesale')}>Start a wholesale enquiry <ArrowRight size={16} aria-hidden="true" /></button></div>
            <ol className="ws-steps">{STEPS.map(([t, d], i) => <li key={t} className="reveal" style={{ transitionDelay: `${i * 80}ms` }}><b>{String(i + 1).padStart(2, '0')}</b><span><strong>{t}</strong>{d}</span></li>)}</ol>
          </div>
        </section>

        <section className="section enquire" id="enquire" ref={formSec} aria-labelledby="enq-h">
          <div className="lx-wrap enq-grid">
            <div className="enq-side reveal">
              <p className="eyebrow">Contact</p><h2 id="enq-h">Send us an enquiry</h2>
              <p className="lead dark">Questions about sizing, delivery, pricing or a bulk order. No payment needed.</p>
              {list.items.length > 0 && <button className="lx-btn lx-btn-line" onClick={() => openEnquiry('retail', 'list_send', list.items[0].name, listMessage(list.items))}>Use my bucket ({itemCount(list.items)})</button>}
            </div>
            <div className="enq-card reveal"><EnquiryForm intent={intent} products={products} /></div>
          </div>
        </section>
      </main>

      <footer className="lx-footer">
        <div className="lx-wrap foot-in">
          <span className="lx-logo light">DAWLX</span>
          <nav aria-label="Footer">
            <Link to="/privacy">Privacy notice</Link>
            <a href="#wholesale">Wholesale</a>
            <a href="mailto:hello@dawlx.example">Contact</a>
            <a href="https://www.instagram.com/" rel="noopener noreferrer" target="_blank">Instagram</a>
            <a href="https://www.linkedin.com/" rel="noopener noreferrer" target="_blank">LinkedIn</a>
            <button className="linklike" onClick={openConsentSettings}>Visit statistics</button>
            <Link to="/admin">Staff sign in</Link>
          </nav>
        </div>
      </footer>

      <QuickView product={quick} inList={(id, size, color) => list.items.some((x) => x.id === id && x.size === size && x.color === color)} onClose={closeQuick}
        onAdd={(p, pick) => { addToList(p, pick); setQuick(null); }} onEnquire={(p, pick) => openEnquiry('retail', 'quickview_enquire', p.name, `${pick.qty} x ${p.name}${lineLabel({ id: p.id, name: p.name, qty: pick.qty, size: pick.size, color: pick.color }) ? ` (${lineLabel({ id: p.id, name: p.name, qty: pick.qty, size: pick.size, color: pick.color })})` : ''}. `)} />
      <EnquiryDrawer open={drawer} items={list.items} products={products} onClose={() => setDrawer(false)} onRemove={list.remove} onQty={list.setQty} onChange={list.change} onClear={list.clear}
        onAsk={() => openEnquiry('retail', 'list_send', list.items[0]?.name ?? '', listMessage(list.items))} />

      <div className={sticky ? 'sticky-cta show' : 'sticky-cta'} aria-hidden={!sticky}>
        <button className="lx-btn lx-btn-solid lx-block" tabIndex={sticky ? 0 : -1} onClick={() => openEnquiry('retail', 'sticky')}>Send an enquiry</button>
      </div>
      <ConsentBanner />
    </div>
  );
}
