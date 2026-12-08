import { Link } from 'react-router-dom';
import LegalLayout, { ContactLine } from './LegalLayout';

const CancellationPolicy = () => (
  <LegalLayout title="Cancellation & Refund Policy" description="How to cancel a booking and how refunds work.">
    <p>
      We don&apos;t take payments online, so in most cases there is nothing to refund. This page explains what happens if you
      cancel, and how any advance you paid us is refunded.
    </p>

    <h2>How to cancel</h2>
    <p>
      Open <Link to="/dashboard" className="underline">My Trips</Link>, choose the booking and press <strong>Cancel</strong>.
      You can also contact us at <ContactLine />. Please tell us as early as you can so we can release the rooms and vehicles.
    </p>

    <h2>Requests that are not yet confirmed</h2>
    <p>Cancel at any time, free of charge.</p>

    <h2>Confirmed bookings</h2>
    <ul>
      <li>You can cancel online any time before your check-in day. From the check-in day onwards, please call or WhatsApp us.</li>
      <li>If you have <strong>not paid anything</strong>, there is no charge.</li>
      <li>If you paid us an <strong>advance</strong>, it is refunded according to how long before check-in you cancel:</li>
    </ul>
    <div className="overflow-x-auto mb-6">
      <table className="w-full text-sm border border-gray-200">
        <thead className="bg-gray-50 text-left">
          <tr><th className="p-3 border-b border-gray-200">When you cancel</th><th className="p-3 border-b border-gray-200">Refund of your advance</th></tr>
        </thead>
        <tbody>
          <tr><td className="p-3 border-b border-gray-100">15 days or more before check-in</td><td className="p-3 border-b border-gray-100">100%</td></tr>
          <tr><td className="p-3 border-b border-gray-100">7 to 14 days before check-in</td><td className="p-3 border-b border-gray-100">50%</td></tr>
          <tr><td className="p-3">Less than 7 days before check-in, or not turning up</td><td className="p-3">No refund</td></tr>
        </tbody>
      </table>
    </div>
    <p>If you paid a hotel or homestay directly, that property&apos;s own cancellation rules apply to that payment.</p>

    <h2>When we have to cancel</h2>
    <p>
      If we or our partners can&apos;t provide something you booked, including because of heavy rain, landslides, road
      closures or orders from the authorities, you can choose another date or a full refund of what you paid for that part.
    </p>

    <h2>Changing dates</h2>
    <p>
      Ask us before your trip. We will move your booking if the stay and services are free on the new dates. Any price
      difference for the new dates applies.
    </p>

    <h2>How refunds are paid</h2>
    <p>Refunds go back the same way you paid (UPI or bank transfer) within 7 working days of the cancellation.</p>
  </LegalLayout>
);

export default CancellationPolicy;
