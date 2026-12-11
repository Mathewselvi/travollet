// A titled list with an icon each (amenities, highlights): [{ name, icon }].
const IconList = ({ id, title, items }) => (items.length ? (
  <section aria-labelledby={id}>
    <h3 id={id} className="text-2xl font-serif font-bold mb-6 text-black">{title}</h3>
    <ul className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
      {items.map(({ name, icon }) => {
        const Icon = icon;
        return (
          <li key={name} className="flex min-w-0 items-center gap-3 text-gray-700">
            <Icon className="h-5 w-5 shrink-0 text-[#153221]" strokeWidth={1.6} aria-hidden="true" />
            <span className="min-w-0 break-words">{name}</span>
          </li>
        );
      })}
    </ul>
  </section>
) : null);

export default IconList;
