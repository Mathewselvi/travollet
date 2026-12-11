import { useState } from 'react';
import { adminAPI, ownerAPI } from '../../utils/api';
import { addDaysInput, formatDate, todayInput, vehicleTypeLabel } from '../../utils/format';
import useAsync from '../../utils/useAsync';

const CALLS = { admin: adminAPI.getVehicleBoard, owner: ownerAPI.getVehicleBoard };
const loadBoard = ([audience, from]) => CALLS[audience](from).then((r) => r.data);
const STEP = 14;

const cellLook = (day) => {
  if (day.closed) return { text: '–', style: 'bg-gray-900 text-white', label: 'closed' };
  if (day.free <= 0) return { text: '0', style: 'bg-red-50 text-red-700', label: 'all out' };
  return { text: day.free, style: day.free < day.total ? 'bg-yellow-50 text-black' : 'bg-green-50 text-green-800', label: `${day.free} of ${day.total} free` };
};

// Two weeks of every bike at a glance: how many are free each day. Tapping a day opens that
// bike's calendar (`onPick(vehicle, date)`). `version` changes when a calendar was changed.
const VehicleBoard = ({ audience, version = 0, pickedId, onPick }) => {
  const today = todayInput();
  const [from, setFrom] = useState(today);
  const { data, loading, error } = useAsync([audience, from, version], loadBoard);

  if (error && !data) return <p className="py-8 text-center text-sm text-gray-600">The calendar could not be loaded. Please refresh the page.</p>;
  if (!data) return <p className="py-8 text-center text-sm text-gray-400" role="status">Loading the calendar…</p>;
  if (!data.vehicles.length) return <p className="py-8 text-center text-sm text-gray-500">No bikes yet.</p>;

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-3">
        <button type="button" onClick={() => setFrom(addDaysInput(from, -STEP) < today ? today : addDaysInput(from, -STEP))} disabled={from <= today} className="px-3 py-2 rounded-lg text-sm font-bold hover:bg-gray-100 disabled:opacity-30" aria-label="Two weeks back">←</button>
        <p className="font-bold text-black text-sm sm:text-base" aria-live="polite">{formatDate(data.from, { year: undefined })} – {formatDate(data.to)}</p>
        <button type="button" onClick={() => setFrom(addDaysInput(from, STEP))} className="px-3 py-2 rounded-lg text-sm font-bold hover:bg-gray-100" aria-label="Two weeks ahead">→</button>
      </div>
      <div className={`overflow-x-auto border border-gray-100 rounded-xl transition-opacity ${loading ? 'opacity-60' : ''}`} data-lenis-prevent>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">How many of each bike are free, day by day</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-white px-3 py-2 text-left text-xs font-bold uppercase tracking-wider text-gray-500">Bike</th>
              {data.days.map((date) => (
                <th key={date} scope="col" className="px-0.5 py-2 text-center text-[10px] font-medium text-gray-500">
                  <span className="block uppercase">{formatDate(date, { weekday: 'short', day: undefined, month: undefined, year: undefined })}</span>
                  <span className={`block text-sm font-bold ${date === today ? 'text-gold' : 'text-black'}`}>{Number(date.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.vehicles.map((vehicle) => (
              <tr key={vehicle._id} className={`border-t border-gray-100 ${vehicle._id === pickedId ? 'bg-gray-50' : ''}`}>
                <th scope="row" className={`sticky left-0 z-10 max-w-[9rem] sm:max-w-none px-3 py-2 text-left font-normal ${vehicle._id === pickedId ? 'bg-gray-50' : 'bg-white'}`}>
                  <button type="button" onClick={() => onPick(vehicle, '')} className="block max-w-full text-left hover:underline">
                    <span className="block truncate font-bold text-black">{vehicle.name}</span>
                    <span className="block truncate text-xs text-gray-500">{vehicle.agency ? vehicle.agency.name : vehicleTypeLabel(vehicle.type)} · {vehicle.total}</span>
                  </button>
                </th>
                {vehicle.days.map((day) => {
                  const look = cellLook(day);
                  return (
                    <td key={day.date} className="p-0.5">
                      <button
                        type="button"
                        onClick={() => onPick(vehicle, day.date)}
                        aria-label={`${vehicle.name}, ${formatDate(day.date, { weekday: 'short', year: undefined })}: ${look.label}`}
                        className={`w-full min-w-9 h-9 rounded-md text-sm font-bold hover:ring-2 hover:ring-gold transition-shadow ${look.style}`}
                      >
                        {look.text}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-500">The number is how many are free that day. Tap one to change it.</p>
    </div>
  );
};

export default VehicleBoard;
