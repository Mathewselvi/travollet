import ListingPage from '../components/ListingPage';
import { userAPI } from '../utils/api';

// 'all', or the dates: then every vehicle comes back with the price and how many are free for
// them (the ones all out included, so the page can offer something similar).
const loadVehicles = (key) => userAPI.getTransportation(key === 'all' ? undefined : { checkIn: key.checkIn, checkOut: key.checkOut, includeFull: 1 }).then((r) => r.data);
const DATE_LABELS = { from: 'Pickup', to: 'Return', guests: 'Travellers' };

// Every bike, scooty and cab, from the Bike Rentals card on the home page.
const VehiclesPage = () => (
  <ListingPage
    meta={['Bikes & vehicles in Munnar', 'Bikes and scooters to ride through Munnar, or a cab with a local driver. Priced per day.']}
    imageKey="home_service_bikes"
    fallback="https://images.unsplash.com/photo-1689600615622-0e6aa9f1a949?q=80&w=1920&auto=format&fit=crop"
    title={<>Bikes &amp; <span className="text-gold">Vehicles</span></>}
    subtitle="Bikes and scooters to ride through Munnar at your own pace, or a cab with a local driver. Priced per day."
    cta={{ title: 'Know your dates?', text: 'See which bikes and scooters are free, with the price for your days.' }}
    heading="Choose Your Ride"
    load={loadVehicles}
    type="transport"
    loadError="We couldn't load the vehicles"
    emptyTitle="Vehicles Coming Soon"
    dateLabels={DATE_LABELS}
    browse
  />
);

export default VehiclesPage;
