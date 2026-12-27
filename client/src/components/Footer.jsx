import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCatalog, useSettings } from '../context/hooks';
import { publicAPI } from '../utils/api';
import { formatPhone, telLink } from '../utils/contact';
import { toast } from '../utils/toast';
import logo from '../assets/logo.png';

const Footer = () => {
  const { settings } = useSettings();
  const { has } = useCatalog();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | sending | done
  const phoneHref = telLink(settings.phone);
  const socials = [['Instagram', settings.instagramUrl], ['Facebook', settings.facebookUrl]].filter(([, url]) => url);

  const subscribe = async (event) => {
    event.preventDefault();
    if (!email.trim()) return;
    setStatus('sending');
    try {
      await publicAPI.subscribe(email.trim());
      setEmail('');
      setStatus('done');
    } catch (error) {
      setStatus('idle');
      toast.error(error);
    }
  };

  return (
    <footer className="no-print bg-black text-white pb-10 overflow-hidden" style={{ paddingBottom: 'calc(40px + env(safe-area-inset-bottom, 0px))' }}>
      <div className="max-w-7xl mx-auto px-6 pt-10">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-12 mb-16">
          <div className="col-span-1 md:col-span-1">
            <Link to="/" className="block mb-6" aria-label="Travollet home">
              <img src={logo} alt="Travollet" width="160" height="160" loading="lazy" decoding="async" className="h-40 w-auto brightness-0 invert" />
            </Link>
            <p className="text-gray-400 text-sm leading-relaxed mb-6">
              Curating extraordinary journeys for the modern explorer. We believe in travel that transforms.
            </p>
            {(phoneHref || settings.email) && (
              <p className="text-gray-400 text-sm leading-relaxed mb-6">
                {phoneHref && <a href={phoneHref} className="inline-block py-1.5 -my-1.5 hover:text-white transition-colors">{formatPhone(settings.phone)}</a>}
                {phoneHref && settings.email && <br />}
                {settings.email && <a href={`mailto:${settings.email}`} className="inline-block py-1.5 -my-1.5 hover:text-white transition-colors break-all">{settings.email}</a>}
              </p>
            )}
            {socials.length > 0 && (
              <div className="flex space-x-4">
                {socials.map(([name, url]) => (
                  <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="py-2 -my-2 text-gray-400 hover:text-white transition-colors">{name}</a>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-widest mb-6">Explore</h2>
            <ul className="space-y-4 text-gray-400 text-sm">
              {has.destinations && <li><Link to="/destinations" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Destinations</Link></li>}
              {has.stays && <li><Link to="/stays" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Stays</Link></li>}
              {has.packages && <li><Link to="/packages" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Packages</Link></li>}
              {has.experiences && <li><Link to="/experiences" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Experiences</Link></li>}
              {has.vehicles && <li><Link to="/vehicles" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Bikes &amp; Vehicles</Link></li>}
              {has.gallery && <li><Link to="/gallery" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Gallery</Link></li>}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-widest mb-6">Company</h2>
            <ul className="space-y-4 text-gray-400 text-sm">
              <li><Link to="/about" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">About Us</Link></li>
              <li><Link to="/contact" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Contact</Link></li>
              <li><Link to="/faq" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">FAQ</Link></li>
              <li><Link to="/cancellation-policy" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Cancellation Policy</Link></li>
              <li><Link to="/terms" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Terms &amp; Conditions</Link></li>
              <li><Link to="/privacy" className="inline-block min-w-11 py-2 -my-2 hover:text-white transition-colors">Privacy Policy</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-widest mb-6">Newsletter</h2>
            <p className="text-gray-400 text-sm mb-4">Subscribe to receive travel inspiration and exclusive offers.</p>
            {status === 'done' ? (
              <p className="text-sm text-gold" role="status">Thank you for subscribing!</p>
            ) : (
              <form className="flex flex-col space-y-4" onSubmit={subscribe}>
                <label htmlFor="newsletter-email" className="sr-only">Email address</label>
                <input
                  id="newsletter-email"
                  type="email"
                  required
                  maxLength={120}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  className="bg-transparent border-b border-gray-700 py-2 text-white focus:outline-none focus:border-white transition-colors placeholder-gray-600"
                />
                <button type="submit" disabled={status === 'sending'} className="py-2 -my-2 text-left text-sm font-medium uppercase tracking-widest hover:text-gray-400 transition-colors disabled:opacity-60">
                  {status === 'sending' ? 'Subscribing…' : <>Subscribe &rarr;</>}
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="border-t border-gray-800 pt-8 flex flex-col md:flex-row justify-between items-center bg-black">
          <p className="text-gray-600 text-xs mb-4 md:mb-0">
            &copy; {new Date().getFullYear()} Travollet. All rights reserved.
          </p>
          <div className="flex space-x-8 text-gray-600 text-xs text-center flex-row">
            <span>Designed for Travellers</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
