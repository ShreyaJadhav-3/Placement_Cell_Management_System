import { useCallback, useEffect, useState } from 'react';
import { api, errMsg } from './api';

// Small data hook: const { data, loading, error, reload } = useFetch('/drives', { params })
export function useFetch(url, opts = {}) {
  const [state, set] = useState({ data: null, loading: true, error: null });
  const key = url + JSON.stringify(opts.params || {});
  const load = useCallback(async () => {
    if (!url) return;
    set((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = await api.get(url, { params: opts.params });
      set({ data: r.data, loading: false, error: null });
    } catch (e) {
      set({ data: null, loading: false, error: errMsg(e) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => set((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}
