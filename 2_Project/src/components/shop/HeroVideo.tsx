import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

// Muted looping brand film. Not played for reduced-motion or data-saver visitors (poster only); a pause button is always available.
export default function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    const skip = window.matchMedia('(prefers-reduced-motion: reduce)').matches || nav.connection?.saveData;
    if (!skip) v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }, []);
  const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) { void v.play(); setPlaying(true); } else { v.pause(); setPlaying(false); } };
  return (
    <div className="hero-film">
      <video ref={ref} muted loop playsInline preload="metadata" poster="/media/poster.jpg" aria-label="Brand film: a suede jacket being buttoned">
        <source src="/media/hero.mp4" type="video/mp4" />
      </video>
      <button className="film-btn" onClick={toggle} aria-label={playing ? 'Pause film' : 'Play film'}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>
    </div>
  );
}
