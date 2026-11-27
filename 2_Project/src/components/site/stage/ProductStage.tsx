import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import GarmentArt from '@/components/site/GarmentArt';
import { colorOf, garmentKind, type LiveProduct as Product } from '@/lib/types';
import { CATEGORY_LABEL, formatPrice } from '@/lib/format';
import { progressForIndex, sectionProgress, shotAt } from './rig';

// three.js (about 150 KB gzipped) is only downloaded when the visitor scrolls near the showroom.
const Stage3D = lazy(() => import('./Stage3D'));

/** True when this browser can create a WebGL context at all (checked once, without keeping the context). */
let webglOk: boolean | undefined;
function canUseWebGL(): boolean {
  if (webglOk !== undefined) return webglOk;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    webglOk = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { webglOk = false; }
  return webglOk;
}
const saveData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

// A failed chunk download or a render error must never break the page: the normal product cards below still work.
class Boundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

type Props = { products: Product[]; onEnquire: (p: Product) => void };

export default function ProductStage({ products, onEnquire }: Props) {
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [near, setNear] = useState(false);      // close enough to start downloading three.js
  const [inView, setInView] = useState(false);  // on screen: render loop runs only now
  const [tabVisible, setTabVisible] = useState(document.visibilityState === 'visible');
  const [index, setIndex] = useState(0);
  const secRef = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const n = products.length;
  const supported = useMemo(() => canUseWebGL() && !saveData(), []);
  const enabled = supported && !failed && n > 0;

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    const vis = () => setTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', vis);
    return () => { mq.removeEventListener('change', on); document.removeEventListener('visibilitychange', vis); };
  }, []);

  // keep the active index valid when staff unpublish products while someone is looking
  useEffect(() => { if (index > Math.max(0, n - 1)) setIndex(Math.max(0, n - 1)); }, [n, index]);

  useEffect(() => {
    const el = secRef.current;
    if (!enabled || !el) return;
    const far = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); far.disconnect(); } }, { rootMargin: '150px 0px' });
    const vis = new IntersectionObserver((es) => es.forEach((e) => setInView(e.isIntersecting)), { rootMargin: '80px 0px' });
    far.observe(el); vis.observe(el);
    return () => { far.disconnect(); vis.disconnect(); };
  }, [enabled]);

  // scroll -> progress (tall section) ; reduced motion -> progress follows the Previous / Next buttons instead
  useEffect(() => {
    if (!enabled) return;
    if (reduced) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = secRef.current; if (!el) return;
      const r = el.getBoundingClientRect();
      progress.current = sectionProgress(r.top, r.height, window.innerHeight);
      const i = shotAt(progress.current, n).index;
      setIndex((cur) => (cur === i ? cur : i));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [enabled, reduced, n]);

  useEffect(() => { if (reduced) progress.current = progressForIndex(index, n); }, [reduced, index, n]);

  const go = useCallback((i: number) => {
    const next = Math.max(0, Math.min(n - 1, i));
    if (reduced) { setIndex(next); return; }
    const el = secRef.current; if (!el) return;
    const travel = el.offsetHeight - window.innerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + progressForIndex(next, n) * travel, behavior: 'smooth' });
  }, [n, reduced]);

  const onFail = useCallback(() => setFailed(true), []);
  if (!enabled) return null; // no WebGL / data saver / error / nothing published: the normal product cards cover it

  const p = products[Math.min(index, n - 1)];
  const style = { '--n': n } as CSSProperties;

  return (
    <section ref={secRef} id="showroom" className={reduced ? 'showroom flat' : 'showroom'} style={style} aria-labelledby="showroom-h">
      <div className="showroom-pin">
        <div className="stage-canvas-wrap">
          <Boundary onFail={onFail}>
            {near ? (
              <Suspense fallback={<div className="stage-poster" aria-hidden="true"><GarmentArt kind={garmentKind(p.category) ?? 'tee'} fill={colorOf(p)} /></div>}>
                <Stage3D products={products} active={inView && tabVisible} reduced={reduced} progress={() => progress.current} onFail={onFail} />
              </Suspense>
            ) : <div className="stage-poster" aria-hidden="true"><GarmentArt kind={garmentKind(p.category) ?? 'tee'} fill={colorOf(p)} /></div>}
          </Boundary>
        </div>
        <div className="stage-vignette" aria-hidden="true" />
        <header className="stage-head">
          <p className="eyebrow">The showroom</p>
          <h2 id="showroom-h">Turn it around. Then ask us about it.</h2>
          {!reduced && <p className="stage-hint" aria-hidden="true">Scroll to walk through the collection</p>}
        </header>
        <div className="stage-card" key={p.id}>
          <p className="stage-count">{String(index + 1).padStart(2, '0')} / {String(n).padStart(2, '0')} · {CATEGORY_LABEL[p.category]}</p>
          <h3>{p.name}</h3>
          {p.description && <p className="stage-desc">{p.description}</p>}
          <dl className="stage-facts">
            <div><dt>Indicative price</dt><dd>{formatPrice(p.price, p.currency)}{p.price ? ` / ${p.unit}` : ''}</dd></div>
            <div><dt>Availability</dt><dd>{p.inStock ? 'In stock' : 'Out of stock'}</dd></div>
            {p.moq > 1 && <div><dt>Minimum order</dt><dd>{p.moq} pieces</dd></div>}
            {(p.colorName || p.colorHex) && <div><dt>Colour</dt><dd><i className="dot-c" style={{ background: colorOf(p) }} aria-hidden="true" />{p.colorName || 'See model'}</dd></div>}
            {p.sizes && p.sizes.length > 0 && <div><dt>Sizes</dt><dd>{p.sizes.join(' · ')}</dd></div>}
          </dl>
          <button className="s-btn s-btn-primary" onClick={() => onEnquire(p)}>Enquire about this <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        {n > 1 && (
          <nav className="stage-nav" aria-label="Showroom">
            <button className="stage-arrow" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous product"><ArrowLeft size={18} /></button>
            <ol>
              {products.map((x, i) => (
                <li key={x.id}><button className={i === index ? 'on' : ''} onClick={() => go(i)} aria-label={`Show ${x.name}`} aria-current={i === index}><span className="sr-only">{x.name}</span></button></li>
              ))}
            </ol>
            <button className="stage-arrow" onClick={() => go(index + 1)} disabled={index === n - 1} aria-label="Next product"><ArrowRight size={18} /></button>
          </nav>
        )}
      </div>
    </section>
  );
}
