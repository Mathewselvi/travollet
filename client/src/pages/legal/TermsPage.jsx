import { Link } from 'react-router-dom';
import { useSettings } from '../../context/hooks';
import LegalLayout, { ContactLine } from './LegalLayout';

const TermsPage = () => {
  const { settings } = useSettings();
  const name = settings.businessName;
  return (
    <LegalLayout title="Terms & Conditions" description={`The terms for booking trips with ${name}.`}>
      <p>
        These terms apply when you use this website or book a trip with {name}. By sending a booking request you agree to
        them, so please read them along with our <Link to="/cancellation-policy" className="underline">cancellation policy</Link>.
      </p>

      <h2>1. What we do</h2>
      <p>
        We plan trips to Munnar and arrange stays, transport and experiences with independent local partners (hotels,
        homestays, drivers and activity operators). Each partner remains responsible for its own service.
      </p>

      <h2>2. Booking requests and confirmation</h2>
      <ul>
        <li>Sending a request does <strong>not</strong> confirm a booking. We check availability with our partners and then confirm by email, phone or WhatsApp.</li>
        <li>A request holds the rooms and services for {settings.requestHoldHours || 48} hours. If we cannot confirm it in that time, we will contact you.</li>
        <li>Your booking is confirmed only when we confirm it. The status in &quot;My Trips&quot; then changes to &quot;Confirmed&quot;.</li>
      </ul>

      <h2>3. Prices</h2>
      <ul>
        <li>Prices are in Indian Rupees and are an estimate until we confirm. If a partner&apos;s price or availability changes before confirmation, we will tell you before anything is final.</li>
        <li>Unless a package says otherwise, prices don&apos;t include meals, entry tickets, camera fees, local permits or personal expenses.</li>
      </ul>

      <h2>4. Payment</h2>
      <p>
        We don&apos;t take payments on this website. When we confirm your booking we will tell you how and when to pay, for
        example by UPI, bank transfer or cash. Ask us for a receipt for any payment you make.
      </p>

      <h2>5. Changes and cancellations</h2>
      <p>
        You can cancel a request at any time, and a confirmed booking before your check-in day, from &quot;My Trips&quot;.
        Refunds of any amount you have paid follow our <Link to="/cancellation-policy" className="underline">cancellation policy</Link>.
      </p>

      <h2>6. Weather, roads and government orders</h2>
      <p>
        Munnar is a hill area. Heavy rain, landslides, road closures and orders from the authorities (for example bans on
        jeep safaris or night travel) can stop some services at short notice. In that case we will offer another date or a
        suitable alternative, or refund what you paid for the part we could not provide.
      </p>

      <h2>7. Your responsibilities</h2>
      <ul>
        <li>Give us correct names, phone numbers, dates and pickup details.</li>
        <li>Carry a valid photo ID. Stays need it at check-in.</li>
        <li>Follow the rules of each stay and the instructions of drivers and guides, especially on jeep safaris, treks and other adventure activities.</li>
      </ul>

      <h2>8. Liability</h2>
      <p>
        We take care in choosing our partners, but we are not responsible for their acts or omissions, or for losses caused
        by events outside our control. Our liability to you is limited to the amount you paid us for the booking. Nothing
        in these terms limits any right you have under Indian consumer protection law.
      </p>

      <h2>9. Accounts</h2>
      <p>Keep your password private. We may suspend accounts that misuse the website or give false information.</p>

      <h2>10. Law and disputes</h2>
      <p>
        These terms are governed by the laws of India. If a dispute cannot be resolved by talking to us first, the courts
        of Idukki district, Kerala will have jurisdiction.
      </p>

      <h2>Contact</h2>
      <p>Questions about these terms? Contact us at <ContactLine />.</p>
    </LegalLayout>
  );
};

export default TermsPage;
