import { createContext } from 'react';

// Context objects live here (not in the provider files) so each provider file exports only a
// component, which keeps React Fast Refresh working.
export const AuthContext = createContext(null);
export const ContentContext = createContext(null);
export const TripContext = createContext(null);
export const SettingsContext = createContext(null);
export const CatalogContext = createContext(null);
