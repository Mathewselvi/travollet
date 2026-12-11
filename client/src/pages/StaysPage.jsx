import ListingPage from '../components/ListingPage';
import { userAPI } from '../utils/api';

// 'all', or the dates: then only the stays with rooms free for them come back, with the price.
const loadStays = (key) => userAPI.getStays('all', key === 'all' ? undefined : key).then((r) => r.data);

// Every stay, from the "Stays" link in the menu and the Stays card on the home page.
const StaysPage = () => (
  <ListingPage
    meta={['Stays in Munnar', 'Resorts, homestays and unique stays in Munnar. Pick your dates to see the price and free rooms, then send a request.']}
    imageKey="home_service_stays"
    fallback="https://images.unsplash.com/photo-1578683010236-d716f9a3f461?q=80&w=1920&auto=format&fit=crop"
    title={<>Munnar <span className="text-gold">Stays</span></>}
    subtitle="Resorts, homestays and unique stays, handpicked by us. Open one to check your dates and send a request."
    cta={{ title: 'Know your dates?', text: 'See which stays have rooms for your group, with the price for your nights.' }}
    heading="Stays in Munnar"
    load={loadStays}
    type="stay"
    loadError="We couldn't load the stays"
    emptyTitle="Stays Coming Soon"
    browse
  />
);

export default StaysPage;
