import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = async () => {
    const r = await api.get('/auth/me');
    setUser(r.data);
    return r.data;
  };

  useEffect(() => {
    if (!localStorage.getItem('pcms_token')) { setReady(true); return; }
    refresh().catch(() => localStorage.removeItem('pcms_token')).finally(() => setReady(true));
  }, []);

  const login = async (email, password, role) => {
    const r = await api.post('/auth/login', { email, password, role });
    localStorage.setItem('pcms_token', r.data.token);
    setUser(r.data.user);
    return r.data.user;
  };

  const logout = () => {
    localStorage.removeItem('pcms_token');
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, ready, login, logout, refresh }}>{children}</AuthCtx.Provider>;
}
