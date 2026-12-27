// How an experience goes, stop by stop.
const DayPlan = ({ stops = [] }) => (stops.length ? (
  <section aria-labelledby="day-plan-title">
    <h3 id="day-plan-title" className="text-2xl font-serif font-bold mb-6 text-black">How the Day Goes</h3>
    <ol>
      {stops.map((stop, i) => (
        <li key={`${stop.time}-${stop.title}-${i}`} className="relative pb-6 pl-8 last:pb-0">
          {i < stops.length - 1 && <span className="absolute bottom-0 left-[5px] top-3 w-px bg-gray-200" aria-hidden="true" />}
          <span className="absolute left-0 top-2 h-[11px] w-[11px] rounded-full bg-gold" aria-hidden="true" />
          {stop.time && <p className="text-sm text-gray-500">{stop.time}</p>}
          <p className="font-semibold text-black">{stop.title}</p>
          {stop.description && <p className="text-gray-600 whitespace-pre-line">{stop.description}</p>}
        </li>
      ))}
    </ol>
  </section>
) : null);

export default DayPlan;
