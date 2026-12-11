import { BadgeCheck, TriangleAlert } from 'lucide-react';
import { formatDate } from '../../utils/format';

// Our own honest word on a stay or experience: what we love, what to know before booking and
// when we were last there. Big booking sites only have strangers' reviews; this is a local
// team that has been there.
const OurTake = ({ note, headsUp = [], visitedOn }) => {
  if (!note && !headsUp.length) return null;
  return (
    <section className="bg-black text-white rounded-2xl p-6 md:p-8" aria-labelledby="our-take">
      <p className="flex items-center gap-2 text-gold text-xs font-bold uppercase tracking-[0.2em] mb-3">
        <BadgeCheck size={16} aria-hidden="true" /> Checked by Travollet
      </p>
      <h3 id="our-take" className="text-2xl font-serif font-bold mb-4">Our Take</h3>
      {note && <p className="text-gray-200 text-lg leading-relaxed whitespace-pre-line">“{note}”</p>}
      {visitedOn && <p className="text-sm text-gray-400 mt-3">Last visited by our team in {formatDate(visitedOn, { day: undefined })}.</p>}
      {headsUp.length > 0 && (
        <div className="mt-6 pt-6 border-t border-white/10">
          <h4 className="font-bold mb-3">Before you book</h4>
          <ul className="space-y-2">
            {headsUp.map((item) => (
              <li key={item} className="flex gap-3 text-gray-300">
                <TriangleAlert size={18} className="text-gold shrink-0 mt-0.5" aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

export default OurTake;
