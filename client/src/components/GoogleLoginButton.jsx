import { useEffect, useRef, useState } from 'react';
import { useAuth, useSettings } from '../context/hooks';
import { toast } from '../utils/toast';

const GSI_SRC = 'https://accounts.google.com/gsi/client';

// Google's script downloads only on the pages that show the button, once per visit.
let gsiPromise = null;
const loadGoogle = () => {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GSI_SRC;
      script.async = true;
      script.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('Google sign-in did not start')));
      script.onerror = () => reject(new Error('Google sign-in could not load'));
      document.head.appendChild(script);
    }).catch((error) => {
      gsiPromise = null; // the next page with the button tries again
      throw error;
    });
  }
  return gsiPromise;
};

// Google Identity Services can only be initialised once per page; the latest button's
// handler is kept here so every page's button logs in through the current context.
let initialisedClientId = null;
let handleCredential = null;

// Google's own "Sign in with Google" button. It gives us an ID token that the server checks
// against our client ID. The client ID comes from the API (GET /api/settings), so the button
// and the server always use the same one. `divider` adds the "Or continue with email" line
// under it; nothing shows when Google sign-in isn't set up on the server.
const GoogleLoginButton = ({ text = 'continue_with', divider }) => {
  const containerRef = useRef(null);
  const { googleLogin } = useAuth();
  const { settings, loaded } = useSettings();
  const clientId = settings.googleClientId;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!clientId) return undefined;
    let active = true;
    handleCredential = async ({ credential }) => {
      const result = await googleLogin(credential);
      if (!result.success) toast.error(result.error);
    };
    loadGoogle()
      .then((gis) => {
        const container = containerRef.current;
        if (!active || !container) return;
        if (initialisedClientId !== clientId) {
          gis.initialize({ client_id: clientId, callback: (response) => handleCredential?.(response) });
          initialisedClientId = clientId;
        }
        container.innerHTML = '';
        gis.renderButton(container, {
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text,
          logo_alignment: 'center',
          width: Math.round(Math.min(400, Math.max(220, container.offsetWidth || 320)))
        });
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [clientId, googleLogin, text]);

  // While the settings load, keep the button's place so the form doesn't jump down later.
  if (loaded && !clientId) return null;
  return (
    <>
      <div className="mb-8">
        {failed
          ? <p className="text-xs text-center text-gray-500">Google sign-in could not load. Please use your email and password.</p>
          : <div ref={containerRef} className="w-full flex justify-center min-h-[44px]" />}
      </div>
      {divider && (
        <div className="relative mb-8">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-gray-300"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-4 bg-white text-gray-500">{divider}</span>
          </div>
        </div>
      )}
    </>
  );
};

export default GoogleLoginButton;
