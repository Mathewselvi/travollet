import { Link } from 'react-router-dom';
import { useSettings } from '../../context/hooks';
import LegalLayout, { ContactLine } from './LegalLayout';

const PrivacyPolicy = () => {
  const { settings } = useSettings();
  const name = settings.businessName;
  return (
    <LegalLayout title="Privacy Policy" description={`How ${name} collects, uses and protects your personal information.`}>
      <p>
        {name} plans trips to Munnar, Kerala. This policy explains what personal information we collect when you use this
        website or book with us, why we need it, and the choices you have. We handle personal data in line with India&apos;s
        Digital Personal Data Protection Act, 2023.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Contact details:</strong> your name, phone number and, if you give it, email address when you send a booking request without an account.</li>
        <li><strong>Account details:</strong> your name, email address, phone number and password. Passwords are stored only in a scrambled (hashed) form that we cannot read. If you sign in with Google, Google shares your name and email address with us.</li>
        <li><strong>Trip details:</strong> dates, number of travellers and rooms, the stays, vehicles and experiences you choose, special requests, and pickup or drop details such as flight or train numbers and times.</li>
        <li><strong>Messages:</strong> what you send us through the website, the contact form, email, phone or WhatsApp.</li>
        <li><strong>Newsletter:</strong> if you subscribe in the website footer, your email address.</li>
        <li><strong>Stored on your device:</strong> your browser keeps your login and the trip you are building, so you stay signed in and don&apos;t lose your choices.</li>
        <li><strong>How you found us:</strong> if you arrive from a link (for example an Instagram post, one of our ads or a Google search), your browser remembers the name of that site and the campaign in the link for 30 days. When you send a booking request we note it, so we know which advertising works. We do not track you on other websites.</li>
        <li><strong>Analytics and advertising cookies:</strong> this website uses Google Analytics 4 and Meta Pixel to measure how many people visit and which pages they read, and to show our ads to people who visited us on Facebook and Instagram. These tools place small cookies in your browser. No names, phone numbers or email addresses are shared with either service. You can opt out of Google Analytics by installing the <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer" className="underline">Google Analytics opt-out add-on</a>, and opt out of Meta Pixel tracking in your <a href="https://www.facebook.com/settings/?tab=ads" target="_blank" rel="noopener noreferrer" className="underline">Facebook ad preferences</a>.</li>
      </ul>
      <p>We do not take online payments, so we never collect or store card or bank details on this website.</p>

      <h2>How we use it</h2>
      <ul>
        <li>To check availability, confirm your booking and arrange your stay, transport and experiences.</li>
        <li>To contact you about your trip by phone, WhatsApp or email.</li>
        <li>To send account emails, such as confirming your email address or resetting your password.</li>
        <li>To send you travel ideas and offers, only if you subscribed to our newsletter. Ask us and we will remove your email from the list.</li>
        <li>To keep records we are required to keep, and to prevent misuse of the website.</li>
      </ul>
      <p>We do not sell your information, and we do not send marketing messages without your permission.</p>

      <h2>Who we share it with</h2>
      <ul>
        <li><strong>Your trip partners:</strong> the stay, driver or activity provider gets the details they need to serve you, such as your name, phone number, dates and number of travellers.</li>
        <li><strong>Service providers that run this website:</strong> hosting (Vercel), database (MongoDB Atlas), image storage (Cloudinary), our email provider, and Google for &quot;Sign in with Google&quot;. They process data for us and may store it outside India.</li>
        <li><strong>Authorities</strong>, when the law requires it.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        We keep your account while it is open, and booking records for as long as needed for accounting and legal purposes.
        Messages and enquiries are deleted when they are no longer needed. Newsletter emails are kept until you ask us to remove them.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>You can see and update your name and phone number on your <Link to="/profile" className="underline">profile page</Link>.</li>
        <li>You can ask for a copy of your data, ask us to correct it, or ask us to delete your account. Some booking records may have to be kept for legal reasons.</li>
        <li>You can withdraw consent at any time. We will then stop using your data except where the law allows or requires us to keep it.</li>
      </ul>

      <h2>Security</h2>
      <p>
        We use encrypted connections (HTTPS), store passwords only as hashes, and limit who can see booking data. No website
        is perfectly secure, so please use a strong password that you don&apos;t use anywhere else.
      </p>

      <h2>Children</h2>
      <p>Bookings must be made by an adult. Children can travel on a booking made by a parent or guardian.</p>

      <h2>Changes and contact</h2>
      <p>
        If we change this policy, we will update the date at the top of this page. For any privacy question or request,
        contact us at <ContactLine />.
      </p>
    </LegalLayout>
  );
};

export default PrivacyPolicy;
