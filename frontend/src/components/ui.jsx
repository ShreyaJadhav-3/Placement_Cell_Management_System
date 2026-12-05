import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Inbox, Info, X } from 'lucide-react';
import { colorFor, initials, title } from '../lib/format';

// ------------------------------------------------------------------ toast
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, type = 'info') => {
    const id = Math.random();
    setItems((s) => [...s, { id, message, type }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 4200);
  }, []);
  const toast = Object.assign((m) => push(m), { success: (m) => push(m, 'success'), error: (m) => push(m, 'error') });
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === 'error' ? <AlertCircle /> : t.type === 'success' ? <CheckCircle2 /> : <Info />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ layout bits
export const PageHeader = ({ title: t, subtitle, actions }) => (
  <div className="page-head">
    <div className="titles"><h1>{t}</h1>{subtitle && <p>{subtitle}</p>}</div>
    {actions && <div className="actions">{actions}</div>}
  </div>
);

export const Card = ({ title: t, sub, actions, children, pad = true, className = '' }) => (
  <section className={`card ${className}`}>
    {(t || actions) && (
      <div className="card-head"><h3>{t} {sub && <span className="sub">· {sub}</span>}</h3>{actions}</div>
    )}
    {pad ? <div className="card-body">{children}</div> : children}
  </section>
);

export const Stat = ({ icon: Icon, label, value, unit, hint }) => (
  <div className="card stat">
    <div className="label">{Icon && <Icon />}{label}</div>
    <div className="value">{value ?? '—'}{unit && <small>{unit}</small>}</div>
    {hint && <div className="hint">{hint}</div>}
  </div>
);

export const Loading = () => <div className="loading"><div className="spinner" /></div>;

export const Empty = ({ icon: Icon = Inbox, title: t = 'Nothing here yet', children }) => (
  <div className="empty"><Icon /><b>{t}</b>{children}</div>
);

export const ErrorBox = ({ error }) => error ? <div className="alert error"><AlertCircle />{error}</div> : null;

export const Avatar = ({ name, size = 32 }) => (
  <span className="avatar" style={{ background: colorFor(name), width: size, height: size, fontSize: size * 0.38 }}>{initials(name)}</span>
);

export const Person = ({ name, sub }) => (
  <div className="person"><Avatar name={name} /><div><b>{name}</b>{sub && <span>{sub}</span>}</div></div>
);

const tone = {
  // placement / account
  PLACED: 'green', UNPLACED: 'amber', OPTED_OUT: 'gray', ACTIVE: 'green', PENDING: 'amber', BLOCKED: 'red',
  // drives
  DRAFT: 'gray', OPEN: 'green', CLOSED: 'amber', COMPLETED: 'indigo',
  // applications
  APPLIED: 'blue', SHORTLISTED: 'indigo', IN_PROCESS: 'amber', SELECTED: 'green', REJECTED: 'red', WITHDRAWN: 'gray',
  // rounds / offers
  PASSED: 'green', FAILED: 'red', ABSENT: 'gray', ACCEPTED: 'green', DECLINED: 'gray', REVOKED: 'red',
  UPCOMING: 'blue', ONGOING: 'amber', ADMIN: 'indigo', STUDENT: 'blue', ALUMNI: 'amber',
};
export const Badge = ({ value, children, color }) => (
  <span className={`badge ${color || tone[value] || 'gray'}`}>{children ?? title(value || '')}</span>
);

export const Progress = ({ value, color = '' }) => (
  <div className={`progress ${color}`}><div style={{ width: `${Math.max(0, Math.min(100, value || 0))}%` }} /></div>
);

// ------------------------------------------------------------------ modal
export function Modal({ open, onClose, title: t, children, footer, wide }) {
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={t}>
        <div className="modal-head"><h2>{t}</h2><button className="btn ghost icon-btn" onClick={onClose} aria-label="Close"><X /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ forms
export const Field = ({ label, help, children, full }) => (
  <div className={`field ${full ? 'full' : ''}`}><label>{label}</label>{children}{help && <span className="help">{help}</span>}</div>
);

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const [id, label] = Array.isArray(t) ? t : [t, t];
        return <button key={id} role="tab" aria-selected={value === id} className={`tab ${value === id ? 'on' : ''}`} onClick={() => onChange(id)}>{label}</button>;
      })}
    </div>
  );
}

export function Seg({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => <button key={String(v)} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

// Controlled form state helper
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const bind = (name, { type } = {}) => ({
    name,
    value: type === 'checkbox' ? undefined : values[name] ?? '',
    checked: type === 'checkbox' ? !!values[name] : undefined,
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })),
  });
  return { values, setValues, bind, set: (k, v) => setValues((s) => ({ ...s, [k]: v })) };
}
