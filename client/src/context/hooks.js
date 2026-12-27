import { useContext } from 'react';
import { AuthContext, CatalogContext, ContentContext, TripContext, SettingsContext } from './contexts';

const required = (context, name) => {
  if (!context) throw new Error(`${name} must be used inside its provider`);
  return context;
};

export const useAuth = () => required(useContext(AuthContext), 'useAuth');
export const useContent = () => required(useContext(ContentContext), 'useContent');
export const useTrip = () => required(useContext(TripContext), 'useTrip');
export const useSettings = () => required(useContext(SettingsContext), 'useSettings');
export const useCatalog = () => required(useContext(CatalogContext), 'useCatalog');
