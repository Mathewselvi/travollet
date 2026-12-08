import { packageAPI } from './api';
import { confirmDialog } from './confirm';
import { toast } from './toast';

// Asks for confirmation (with the refund rules), then cancels. Resolves true when cancelled.
export const cancelBookingFlow = async (booking) => {
  const confirmed = booking.status === 'confirmed';
  const ok = await confirmDialog({
    title: confirmed ? 'Cancel this confirmed trip?' : 'Cancel this request?',
    message: confirmed
      ? 'We will release your rooms and vehicles. If you paid an advance, it is refunded as per our cancellation policy: 100% if 15+ days before check-in, 50% if 7–14 days, none within 7 days.'
      : 'Nothing has been charged, so there is no cost to cancel.',
    confirmText: 'Yes, cancel',
    cancelText: 'Keep it',
    danger: true
  });
  if (!ok) return false;
  try {
    await packageAPI.cancelPackage(booking._id);
    toast.success('Cancelled. We have let our team know.');
    return true;
  } catch (error) {
    toast.error(error);
    return false;
  }
};

export const removeBookingFlow = async (booking) => {
  const ok = await confirmDialog({
    title: 'Remove from your list?',
    message: 'This removes it from My Trips for good.',
    confirmText: 'Remove',
    danger: true
  });
  if (!ok) return false;
  try {
    await packageAPI.removePackage(booking._id);
    toast.success('Removed');
    return true;
  } catch (error) {
    toast.error(error);
    return false;
  }
};
