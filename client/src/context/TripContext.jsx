import { useCallback, useEffect, useMemo, useReducer } from 'react';
import { TripContext } from './contexts';

// The "trip" a visitor builds while browsing (a stay, a vehicle, experiences, and the dates
// entered on a stay's page). It is kept in the browser and pre-fills the Plan Your Trip page.
const EMPTY = { stay: null, transportation: null, sightseeing: [], dates: null };
const STORAGE_KEY = 'tripCart';

const load = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object' && Array.isArray(saved.sightseeing)) return { ...EMPTY, ...saved };
  } catch {
    // corrupted or blocked storage: start empty
  }
  return EMPTY;
};

const reducer = (state, action) => {
  switch (action.type) {
    case 'ADD_STAY':
      return { ...state, stay: action.payload };
    case 'ADD_TRANSPORT':
      return { ...state, transportation: action.payload };
    case 'ADD_ACTIVITY':
      if (state.sightseeing.some((item) => item._id === action.payload._id)) return state;
      return { ...state, sightseeing: [...state.sightseeing, action.payload] };
    case 'REMOVE_ACTIVITY':
      return { ...state, sightseeing: state.sightseeing.filter((item) => item._id !== action.payload) };
    case 'SET_DATES':
      return { ...state, dates: action.payload };
    case 'CLEAR_TRIP':
      return EMPTY;
    default:
      return state;
  }
};

export const TripProvider = ({ children }) => {
  const [trip, dispatch] = useReducer(reducer, undefined, load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
    } catch {
      // storage blocked: the trip just won't survive a reload
    }
  }, [trip]);

  const addStay = useCallback((stay) => dispatch({ type: 'ADD_STAY', payload: stay }), []);
  const addTransportation = useCallback((transport) => dispatch({ type: 'ADD_TRANSPORT', payload: transport }), []);
  const addActivity = useCallback((activity) => dispatch({ type: 'ADD_ACTIVITY', payload: activity }), []);
  const removeActivity = useCallback((id) => dispatch({ type: 'REMOVE_ACTIVITY', payload: id }), []);
  const setTripDates = useCallback((dates) => dispatch({ type: 'SET_DATES', payload: dates }), []);
  const clearTrip = useCallback(() => dispatch({ type: 'CLEAR_TRIP' }), []);

  const itemCount = (trip.stay ? 1 : 0) + (trip.transportation ? 1 : 0) + trip.sightseeing.length;

  const value = useMemo(() => ({
    trip, itemCount, addStay, addTransportation, addActivity, removeActivity, setTripDates, clearTrip
  }), [trip, itemCount, addStay, addTransportation, addActivity, removeActivity, setTripDates, clearTrip]);

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
};
