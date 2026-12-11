import { useCallback, useEffect, useMemo, useState } from 'react';
import { publicAPI } from '../utils/api';
import { SettingsContext } from './contexts';

const DEFAULTS = {
  businessName: 'Travollet',
  phone: '',
  whatsappNumber: '',
  email: '',
  address: '',
  mapUrl: '',
  instagramUrl: '',
  facebookUrl: '',
  googleReviewUrl: '',
  aboutText: '',
  requestHoldHours: 48,
  // Share of the trip total paid in advance once a request is confirmed.
  advancePercent: 30,
  googleRating: 0,
  googleReviewCount: 0,
  // From the API's GOOGLE_CLIENT_ID; empty when Google sign-in is not set up.
  googleClientId: ''
};

// Business contact details the owner sets in Admin → Settings (phone, WhatsApp, address…).
export const SettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  const refreshSettings = useCallback(async () => {
    try {
      const { data } = await publicAPI.getSettings();
      setSettings({ ...DEFAULTS, ...data });
    } catch {
      // keep what we have
    }
  }, []);

  useEffect(() => {
    let active = true;
    publicAPI.getSettings()
      .then(({ data }) => {
        if (active) setSettings({ ...DEFAULTS, ...data });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(() => ({ settings, loaded, refreshSettings }), [settings, loaded, refreshSettings]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};
