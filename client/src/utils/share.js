import { toast } from './toast';

// Share a stay, experience or bike with the group: the phone's own share menu, otherwise copy the link
// (or open WhatsApp when the browser does not allow copying).
export const shareItem = async (item) => {
  const url = window.location.href.split('#')[0];
  const text = `${item.name} in Munnar, on Travollet`;
  if (navigator.share) {
    try {
      await navigator.share({ title: item.name, text, url });
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success('Link copied. Paste it in your group chat.');
  } catch {
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}: ${url}`)}`, '_blank', 'noopener,noreferrer');
  }
};
