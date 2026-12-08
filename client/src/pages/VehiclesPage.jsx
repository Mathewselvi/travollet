import ListingPage from '../components/ListingPage';
import { userAPI } from '../utils/api';

const loadVehicles = () => userAPI.getTransportation().then((r) => r.data);

// Every vehicle, from the Bike Rentals card on the home page.
const VehiclesPage = () => (
  <ListingPage
    meta={['Bikes & vehicles in Munnar', 'Bikes and scooters to ride through Munnar, or a cab with a local driver. Priced per day.']}
    imageKey="home_service_bikes"
    fallback="https://images.unsplash.com/photo-1689600615622-0e6aa9f1a949?q=80&w=1920&auto=format&fit=crop"
    title={<>Bikes &amp; <span className="text-gold">Vehicles</span></>}
    subtitle="Bikes and scooters to ride through Munnar at your own pace, or a cab with a local driver. Priced per day."
    cta={{ title: 'Know your dates?', text: 'See which vehicles are free on your dates, with the price for your days.' }}
    heading="Choose Your Ride"
    load={loadVehicles}
    type="transport"
    loadError="We couldn't load the vehicles"
    emptyTitle="Vehicles Coming Soon"
  />
);

export default VehiclesPage;
