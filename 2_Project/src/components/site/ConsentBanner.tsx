import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getConsent, setConsent } from '@/lib/track';

// Non-blocking choice about anonymous visit statistics. Default is "no tracking" until the visitor decides.
export default function ConsentBanner() {
  const [open, setOpen] = useState(getConsent() === null);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener('dawlx:openconsent', show);
    return () => window.removeEventListener('dawlx:openconsent', show);
  }, []);
  if (!open) return null;
  const choose = (v: 'granted' | 'denied') => { setConsent(v); setOpen(false); };
  return (
    <div className="consent" role="region" aria-label="Visit statistics choice">
      <p>
        May we count visits anonymously? We record which page and button were used, never your name, email or IP address.
        {' '}<Link to="/privacy">Read how this works</Link>.
      </p>
      <div className="consent-actions">
        <button className="s-btn s-btn-ghost" onClick={() => choose('denied')}>No thanks</button>
        <button className="s-btn s-btn-primary" onClick={() => choose('granted')}>Allow</button>
      </div>
    </div>
  );
}
