import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import '@/site.css';
import ConsentBanner from '@/components/site/ConsentBanner';
import { openConsentSettings } from '@/lib/track';

// Plain-language notice for the prototype. A real launch needs legal review for each target country.
export default function Privacy() {
  useEffect(() => { document.title = 'Privacy notice | DAWLX'; window.scrollTo(0, 0); }, []);
  return (
    <div className="site">
      <header className="s-header scrolled"><div className="wrap s-header-in"><Link to="/" className="logo">DAWLX</Link><Link to="/#enquire" className="s-btn s-btn-primary s-btn-sm">Send an enquiry</Link></div></header>
      <main id="main" className="wrap prose">
        <h1>Privacy notice</h1>
        <p className="lead">This explains what DAWLX collects, why, and how you can change your mind. This is a prototype notice and needs legal review before a real launch.</p>

        <h2>When you send an enquiry</h2>
        <p>We collect your name, email and message, and optionally your phone, country, business name and order size. We use them to reply to you. We need your agreement to do this, and we save the wording you agreed to and the time.</p>

        <h2>News and offers</h2>
        <p>This is a separate, optional choice. It is never ticked for you. We do not send promotional email to anyone who did not choose it.</p>

        <h2>Anonymous visit statistics</h2>
        <p>Only if you press “Allow”, we store a random code in your browser, the page you viewed and which button you pressed. We never record your name, email or IP address in these statistics. Choose “No thanks”, or change your choice below, and the code is deleted. If you arrive from a campaign link, we remember where you came from for this visit only, and attach it to an enquiry if you send one.</p>
        <p><button className="s-btn s-btn-outline" onClick={openConsentSettings}>Change my choice</button></p>

        <h2>Who can see your enquiry</h2>
        <p>Only signed-in DAWLX staff. Enquiries are not published or sold.</p>

        <h2>How long we keep it</h2>
        <p>Enquiries that did not become customers, and spam, are reviewed by an administrator and anonymised once they have been untouched for 12 months: your name, email, phone, company and message are removed.</p>

        <h2>Withdraw consent or ask a question</h2>
        <p>Every marketing email from us includes a one-click unsubscribe link. You can also write to <a href="mailto:hello@dawlx.example">hello@dawlx.example</a> and we will clear your marketing choice or delete your enquiry. <Link to="/">Back to the website</Link>.</p>
      </main>
      <ConsentBanner />
    </div>
  );
}
