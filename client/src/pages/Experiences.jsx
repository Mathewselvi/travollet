import ListingPage from '../components/ListingPage';
import { userAPI } from '../utils/api';

// 'all', or the trip dates: then only the experiences with places on one of those days come
// back, with the days.
const loadExperiences = (key) => userAPI.getSightseeing(key === 'all' ? undefined : key).then((r) => r.data);

// Laid out like the category pages: photo banner, a card that overlaps it, then the list.
const Experiences = () => (
  <ListingPage
    meta={['Things to do in Munnar', 'Jeep safaris, tea factory visits, treks, boating and more. Add them to your Munnar trip.']}
    imageKey="experiences_hero_bg"
    fallback="https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1920&auto=format&fit=crop"
    title={<>Munnar <span className="text-gold">Experiences</span></>}
    subtitle="Jeep safaris, tea estates, treks and boat rides. Open one to see the price for your group and send a request."
    cta={{
      title: 'Know your dates?',
      text: 'See which experiences have places while you are in Munnar, priced for your group.',
      link: { text: 'Planning the whole trip?', label: 'Start Customizing Now', to: '/customize' }
    }}
    heading="Things to Do in Munnar"
    load={loadExperiences}
    type="activity"
    loadError="We couldn't load the experiences"
    emptyTitle="Experiences Coming Soon"
    emptyText="Ask us what's on during your dates."
    dateLabels={{ from: 'Arriving', to: 'Leaving' }}
    browse
  />
);

export default Experiences;
