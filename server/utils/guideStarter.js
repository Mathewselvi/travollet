const GuidePlace = require('../models/GuidePlace');

// Well-known sights around Munnar, added once so the virtual guide has something to show from
// day one. Positions are from OpenStreetMap. The team can edit, hide or delete any of them in
// Admin → Guide Places, and adds restaurants and cafés themselves (we don't guess those).
const STARTER_PLACES = [
  { name: 'Mattupetty Dam', category: 'lake_dam', area: 'Mattupetty, Munnar–Top Station road', lat: 10.1063, lng: 77.1239, description: 'A dam and lake in the hills above Munnar town, surrounded by tea estates and grassland. Boating on the lake is popular.' },
  { name: 'Echo Point', category: 'lake_dam', area: 'Munnar–Top Station road', lat: 10.1208, lng: 77.1517, description: 'A lakeside spot on the road to Top Station, known for the echo that comes back across the water.' },
  { name: 'Kundala Lake & Dam', category: 'lake_dam', area: 'Kundala, Munnar–Top Station road', lat: 10.1437, lng: 77.1990, description: 'A quieter lake further up the Top Station road, with boating and tea estates all around.' },
  { name: 'Top Station', category: 'viewpoint', area: 'Kerala–Tamil Nadu border', lat: 10.1183, lng: 77.2447, description: 'The highest point on the Munnar–Top Station road, with wide views down over the Tamil Nadu plains on clear days.' },
  { name: 'Eravikulam National Park (Rajamala)', category: 'park', area: 'Rajamala, Munnar–Marayoor road', lat: 10.1425, lng: 77.0361, description: 'Protected grasslands and shola forest, home of the Nilgiri tahr. Visitors go in by the park\'s own bus from the Rajamala entrance. The park closes for a few weeks in the calving season, usually around February and March.' },
  { name: 'Tea Museum (Kannan Devan Hills)', category: 'heritage', area: 'Nallathanni, Munnar', lat: 10.0942, lng: 77.0507, description: 'A museum on the history of tea in Munnar, with old machines, photos and a look at how tea is made.' },
  { name: 'Attukad Waterfalls', category: 'waterfall', area: 'Pallivasal, near Munnar', lat: 10.0535, lng: 77.0586, description: 'A waterfall in the valley between Munnar and Pallivasal. It is at its fullest in and just after the monsoon.' },
  { name: 'Pothamedu Viewpoint', category: 'viewpoint', area: 'Pothamedu, near Munnar', lat: 10.0615, lng: 77.0648, description: 'A viewpoint over tea, coffee and cardamom plantations and the valleys around Munnar.' },
  { name: 'Anayirankal Dam', category: 'lake_dam', area: 'Chinnakanal side, Munnar–Kumily road', lat: 10.0094, lng: 77.2074, description: 'A reservoir surrounded by tea estates and forest, a calm stop on the road towards Chinnakanal and Poopara.' },
  { name: 'Kolukkumalai', category: 'tea_estate', area: 'Above Suryanelli', lat: 10.0827, lng: 77.2218, description: 'One of the highest tea estates in the area, reached by jeep from Suryanelli. Known for sunrise above the clouds.' },
  { name: 'Cheeyappara Waterfalls', category: 'waterfall', area: 'Kochi–Munnar road, near Neriyamangalam', lat: 10.0541, lng: 76.8299, description: 'A tall, stepped waterfall right beside the Kochi–Munnar road. An easy stop on the way up to Munnar.' },
  { name: 'Valara Waterfalls', category: 'waterfall', area: 'Kochi–Munnar road, near Neriyamangalam', lat: 10.0466, lng: 76.8395, description: 'A waterfall in the forest along the Kochi–Munnar road, close to Cheeyappara.' }
];

// Adds the starter places only when the list is empty, so anything the team deleted or edited
// is never brought back.
const ensureStarterPlaces = async () => {
  if (await GuidePlace.estimatedDocumentCount() > 0) return 0;
  await GuidePlace.insertMany(STARTER_PLACES.map(({ lat, lng, ...place }) => ({ ...place, coordinates: { lat, lng }, isActive: true })));
  return STARTER_PLACES.length;
};

module.exports = { ensureStarterPlaces, STARTER_PLACES };
