import { useCallback, useEffect, useMemo, useReducer } from 'react';
import { authAPI } from '../utils/api';
import { messageFrom } from '../utils/toast';
import { AuthContext } from './contexts';

const storage = {
  get: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // storage blocked (private mode): stay logged in for this tab only
    }
  },
  remove: (key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }
};

const reducer = (state, action) => {
  switch (action.type) {
    case 'SET_USER':
      return { user: action.user, isAuthenticated: Boolean(action.user), loading: false };
    case 'DONE':
      return { ...state, loading: false };
    default:
      return state;
  }
};

export const AuthProvider = ({ children }) => {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({
    user: null,
    isAuthenticated: false,
    loading: Boolean(storage.get('token'))
  }));

  const setSession = useCallback((token, user) => {
    if (token) storage.set('token', token);
    dispatch({ type: 'SET_USER', user });
  }, []);

  const logout = useCallback(() => {
    storage.remove('token');
    dispatch({ type: 'SET_USER', user: null });
  }, []);

  // Restore the session on page load.
  useEffect(() => {
    if (!storage.get('token')) return undefined;
    let active = true;
    authAPI.getProfile()
      .then(({ data }) => {
        if (active) dispatch({ type: 'SET_USER', user: data.user });
      })
      .catch((error) => {
        if (!active) return;
        if (error.response?.status === 401) {
          storage.remove('token');
          dispatch({ type: 'SET_USER', user: null });
        } else {
          dispatch({ type: 'DONE' });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // The API layer fires this when the server rejects the session (expired, password changed).
  useEffect(() => {
    window.addEventListener('auth:expired', logout);
    return () => window.removeEventListener('auth:expired', logout);
  }, [logout]);

  const run = useCallback(async (request) => {
    try {
      const { data } = await request();
      setSession(data.token, data.user);
      return { success: true, data };
    } catch (error) {
      return { success: false, error: messageFrom(error) };
    }
  }, [setSession]);

  const login = useCallback((credentials) => run(() => authAPI.login(credentials)), [run]);
  const register = useCallback((userData) => run(() => authAPI.register(userData)), [run]);
  const googleLogin = useCallback((credential) => run(() => authAPI.googleLogin(credential)), [run]);
  const resetPassword = useCallback((token, password) => run(() => authAPI.resetPassword(token, password)), [run]);
  const changePassword = useCallback((data) => run(() => authAPI.changePassword(data)), [run]);
  const updateUser = useCallback((user) => dispatch({ type: 'SET_USER', user }), []);

  const value = useMemo(() => ({
    ...state,
    login,
    register,
    googleLogin,
    resetPassword,
    changePassword,
    logout,
    updateUser
  }), [state, login, register, googleLogin, resetPassword, changePassword, logout, updateUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
