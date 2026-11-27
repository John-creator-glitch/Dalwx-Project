import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import '@/site.css';
import { api, ApiError } from '@/lib/api';

// Public one-click page behind the unsubscribe link in DAWLX emails.
export default function Unsubscribe() {
  const token = useSearchParams()[0].get('token') ?? '';
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'invalid' | 'error'>(token ? 'idle' : 'invalid');
  const confirm = async () => {
    setState('busy');
    try { await api.unsubscribe(token); setState('done'); }
    catch (e) { setState(e instanceof ApiError && (e.status === 404 || e.status === 400) ? 'invalid' : 'error'); }
  };
  return (
    <div className="site">
      <header className="s-header scrolled"><div className="wrap s-header-in"><Link to="/" className="logo">DAWLX</Link></div></header>
      <main id="main" className="wrap prose">
        <h1>Marketing emails</h1>
        {state === 'done' && <p className="lead" role="status">Done. You will no longer receive news and offers from DAWLX. We will still reply to any enquiry you sent us.</p>}
        {state === 'invalid' && <p className="lead" role="alert">This link is not valid. Write to <a href="mailto:hello@dawlx.example">hello@dawlx.example</a> and we will stop marketing emails for you.</p>}
        {state === 'error' && <p className="lead" role="alert">Something went wrong. Please try again in a moment.</p>}
        {(state === 'idle' || state === 'busy' || state === 'error') && (
          <>
            <p className="lead">Press the button to stop receiving news and offers from DAWLX.</p>
            <button className="s-btn s-btn-primary s-btn-lg" onClick={confirm} disabled={state === 'busy'}>{state === 'busy' ? 'Please wait…' : 'Stop marketing emails'}</button>
          </>
        )}
        <p><Link to="/">Back to the website</Link></p>
      </main>
    </div>
  );
}
