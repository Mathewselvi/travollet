// The area a stay or experience is in, about a kilometre across, drawn from OpenStreetMap
// tiles. The exact spot is shared once we confirm the booking, so guests come to us and not
// to the owner.
const TILE = 256;
const ZOOM = 13;

const tileX = (lng) => ((lng + 180) / 360) * 2 ** ZOOM;
const tileY = (lat) => {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** ZOOM;
};

const AreaMap = ({ area, caption = 'Exact location shared after we confirm your booking.' }) => {
  if (!area || !Number.isFinite(area.lat) || !Number.isFinite(area.lng)) return null;
  const cx = tileX(area.lng);
  const cy = tileY(area.lat);
  const tiles = [];
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      const x = Math.floor(cx) + dx;
      const y = Math.floor(cy) + dy;
      tiles.push({ x, y, left: (x - cx) * TILE, top: (y - cy) * TILE });
    }
  }
  return (
    <section aria-labelledby="area-map">
      <h3 id="area-map" className="text-2xl font-serif font-bold mb-6 text-black">Where You&apos;ll Be</h3>
      <div className="relative h-64 md:h-72 rounded-2xl overflow-hidden border border-gray-200 bg-gray-100" role="img" aria-label={`Map of the area. ${caption}`}>
        {tiles.map((t) => (
          <img
            key={`${t.x}-${t.y}`}
            src={`https://tile.openstreetmap.org/${ZOOM}/${t.x}/${t.y}.png`}
            alt=""
            loading="lazy"
            decoding="async"
            width={TILE}
            height={TILE}
            className="absolute max-w-none select-none"
            style={{ left: `calc(50% + ${t.left}px)`, top: `calc(50% + ${t.top}px)`, width: TILE, height: TILE }}
            onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
          />
        ))}
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 rounded-full bg-gold/25 border-2 border-gold" aria-hidden="true" />
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="absolute bottom-1 right-1 bg-white/90 px-1.5 py-0.5 rounded text-[10px] text-gray-600 hover:text-black">
          © OpenStreetMap contributors
        </a>
      </div>
      <p className="text-sm text-gray-500 mt-3">{caption}</p>
    </section>
  );
};

export default AreaMap;
