import { useState } from 'react';
import { useSettings } from '../context/hooks';
import PageHero from '../components/ui/PageHero';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { publicAPI } from '../utils/api';
import { toast } from '../utils/toast';
import { formatPhone, isValidPhone, PHONE_HINT, telLink, whatsappLink } from '../utils/contact';
import { todayInput } from '../utils/format';
import usePageMeta from '../utils/usePageMeta';
import { trackContact, trackLead } from '../utils/analytics';

const EMPTY = { name: '', phone: '', email: '', travelDate: '', guests: '', message: '' };

// Same field look as the booking form.
const fieldClass = 'w-full p-4 rounded-xl border border-gray-200 focus:border-black outline-none transition-colors text-lg';
const labelClass = 'block text-sm font-bold uppercase text-gray-500 mb-3';

const Icon = ({ d }) => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
    {[].concat(d).map((path) => <path key={path} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d={path} />)}
  </svg>
);
const PHONE = 'M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z';
const MAIL = 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z';
const PIN = ['M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z', 'M15 11a3 3 0 11-6 0 3 3 0 016 0z'];

const CARD = 'flex items-center gap-5 bg-white rounded-2xl p-6 border border-gray-100 shadow-sm transition-all duration-500';

// One way to reach us: a black circle with a gold icon, a small label and the detail.
const ContactCard = ({ href, external, icon, label, children, onClick }) => {
  const body = (
    <>
      <span className="shrink-0 w-12 h-12 rounded-full bg-black text-gold grid place-items-center">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-bold uppercase tracking-widest text-gray-400 mb-1">{label}</span>
        <span className="block text-lg font-bold text-black break-words">{children}</span>
      </span>
    </>
  );
  if (!href) return <div className={CARD}>{body}</div>;
  return (
    <a
      href={href}
      onClick={onClick}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={`${CARD} hover:border-gold/50 hover:shadow-2xl hover:shadow-gray-200/50`}
    >
      {body}
    </a>
  );
};

const ContactPage = () => {
  const { settings } = useSettings();
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  usePageMeta('Contact us', 'Questions about a Munnar trip? Call, WhatsApp or send us a message.');

  const waHref = whatsappLink(settings.whatsappNumber, 'Hi! I am planning a trip to Munnar.');
  const phoneHref = telLink(settings.phone);
  const update = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!isValidPhone(form.phone)) {
      toast.error(`Please enter a valid phone number: ${PHONE_HINT}.`);
      return;
    }
    setSending(true);
    try {
      await publicAPI.sendEnquiry({ ...form, guests: form.guests ? Number(form.guests) : undefined });
      trackLead({ type: 'contact-form' });
      setSent(true);
      setForm(EMPTY);
    } catch (error) {
      toast.error(error);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 pb-24">
      <PageHero
        imageKey="contact_hero_bg"
        fallback="https://images.unsplash.com/photo-1506461883276-594a12b11cf3?q=80&w=1920&auto=format&fit=crop"
        title={<>Get in <span className="text-gold">Touch</span></>}
        subtitle="Ask us anything about your Munnar trip: the best time to visit, which stay suits your family, how to get here. No account needed."
      />

      <div className="max-w-7xl mx-auto px-6 -mt-20 relative z-10 grid grid-cols-1 lg:grid-cols-5 gap-8 items-start">
        <div className="lg:col-span-3 bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
          <div className="bg-black p-8 text-center">
            <h2 className="text-3xl md:text-4xl font-serif font-bold text-white mb-2">Send Us a Message</h2>
            <p className="text-gray-400">We will call or WhatsApp you back on the number you give us.</p>
          </div>

          {sent ? (
            <div className="p-8 md:p-12 text-center" role="status">
              <div className="w-20 h-20 mx-auto mb-6 rounded-full bg-green-50 text-green-600 grid place-items-center">
                <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" /></svg>
              </div>
              <h3 className="text-3xl font-serif font-bold text-black mb-3">Thank you! Message received.</h3>
              <p className="text-gray-500 text-lg font-light mb-10">We will get back to you on the phone number you gave us.</p>
              <button type="button" className="btn-unified" onClick={() => setSent(false)}>Send Another Message</button>
            </div>
          ) : (
            <form onSubmit={submit} className="p-8 md:p-12 space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div>
                  <label htmlFor="contact-name" className={labelClass}>Your name *</label>
                  <input id="contact-name" name="name" value={form.name} onChange={update} className={fieldClass} required maxLength={80} autoComplete="name" />
                </div>
                <div>
                  <label htmlFor="contact-phone" className={labelClass}>Phone / WhatsApp *</label>
                  <input id="contact-phone" name="phone" type="tel" value={form.phone} onChange={update} className={fieldClass} required autoComplete="tel" placeholder="98470 12345" />
                </div>
                <div>
                  <label htmlFor="contact-email" className={labelClass}>
                    Email <span className="normal-case font-normal text-gray-400">(optional)</span>
                  </label>
                  <input id="contact-email" name="email" type="email" value={form.email} onChange={update} className={fieldClass} autoComplete="email" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_6rem] gap-8 sm:gap-4">
                  <div>
                    <label htmlFor="contact-date" className={labelClass}>Travel date</label>
                    <input id="contact-date" name="travelDate" type="date" min={todayInput()} value={form.travelDate} onChange={update} className={fieldClass} />
                  </div>
                  <div>
                    <label htmlFor="contact-guests" className={labelClass}>Travellers</label>
                    <input id="contact-guests" name="guests" type="number" min="1" max="100" value={form.guests} onChange={update} className={fieldClass} />
                  </div>
                </div>
              </div>
              <div>
                <label htmlFor="contact-message" className={labelClass}>Message *</label>
                <textarea
                  id="contact-message"
                  name="message"
                  value={form.message}
                  onChange={update}
                  rows="5"
                  className={fieldClass}
                  required
                  minLength={5}
                  maxLength={2000}
                  placeholder="Tell us what you have in mind…"
                />
              </div>
              <button
                type="submit"
                disabled={sending}
                className={`w-full py-5 rounded-xl font-bold uppercase tracking-widest text-lg transition-all shadow-lg hover:shadow-xl ${sending
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-black text-white hover:bg-gold hover:text-black transform hover:-translate-y-1'}`}
              >
                {sending ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          )}
        </div>

        <aside className="lg:col-span-2 space-y-6" aria-label="Other ways to reach us">
          {waHref && (
            <ContactCard href={waHref} external icon={<WhatsAppIcon className="w-5 h-5" />} label="Chat on WhatsApp" onClick={() => trackContact({ method: 'whatsapp' })}>
              {formatPhone(settings.whatsappNumber)}
            </ContactCard>
          )}
          {phoneHref && (
            <ContactCard href={phoneHref} icon={<Icon d={PHONE} />} label="Call Us" onClick={() => trackContact({ method: 'phone' })}>
              {formatPhone(settings.phone)}
            </ContactCard>
          )}
          {settings.email && (
            <ContactCard href={`mailto:${settings.email}`} icon={<Icon d={MAIL} />} label="Email">
              {settings.email}
            </ContactCard>
          )}
          {settings.address && (
            <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm">
              <div className="flex items-start gap-5">
                <span className="shrink-0 w-12 h-12 rounded-full bg-black text-gold grid place-items-center"><Icon d={PIN} /></span>
                <div className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-widest text-gray-400 mb-1">Visit Us</span>
                  <p className="text-black font-medium leading-relaxed">{settings.address}</p>
                  {settings.mapUrl && (
                    <a href={settings.mapUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-3 text-xs font-bold uppercase tracking-widest text-black border-b border-black pb-0.5 hover:text-gold hover:border-gold transition-colors">
                      Open in Google Maps
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
          {!waHref && !phoneHref && !settings.email && (
            <div className="bg-white rounded-2xl p-6 border border-gray-100 shadow-sm text-gray-600">
              Use the form and we will get back to you on the phone number you give us.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export default ContactPage;
