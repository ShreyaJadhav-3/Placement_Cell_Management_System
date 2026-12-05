import axios from 'axios';

// VITE_API_URL is set on Vercel (e.g. https://pcms-api.onrender.com/api);
// in development it is empty and Vite proxies /api to the backend.
export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 30000 });

api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem('pcms_token');
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem('pcms_token')) {
      localStorage.removeItem('pcms_token');
      if (!location.pathname.startsWith('/login')) location.assign('/login?expired=1');
    }
    return Promise.reject(err);
  },
);

export const errMsg = (e) => e?.response?.data?.error || e?.message || 'Something went wrong';
