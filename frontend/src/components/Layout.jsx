import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, Bell, BookOpen, Briefcase, Building2, ChevronDown, ClipboardCheck, GraduationCap, Handshake,
  LayoutDashboard, LogOut, Menu, MessagesSquare, ScrollText, Settings, ShieldCheck, Trophy, UserCircle, Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { Avatar, Modal } from './ui';
import logo from '../logo.svg';

const NAV = {
  ADMIN: [
    ['Overview', [['/app', 'Dashboard', LayoutDashboard, true]]],
    ['Placement', [['/app/drives', 'Drives', Briefcase], ['/app/companies', 'Companies', Building2], ['/app/offers', 'Offers', Trophy]]],
    ['People', [['/app/students', 'Students', GraduationCap], ['/app/verifications', 'Verifications', ShieldCheck, false, 'pending'], ['/app/alumni', 'Alumni', Users]]],
    ['Programs', [['/app/trainings', 'Trainings', BookOpen], ['/app/notices', 'Notices', Bell], ['/app/experiences', 'Experiences', ScrollText]]],
    ['Insights', [['/app/reports', 'Reports', BarChart3], ['/app/settings', 'Policy', Settings]]],
  ],
  STUDENT: [
    ['Overview', [['/app', 'Dashboard', LayoutDashboard, true]]],
    ['Placement', [['/app/drives', 'Drives', Briefcase], ['/app/applications', 'My applications', ClipboardCheck], ['/app/offers', 'Offers', Trophy]]],
    ['Grow', [['/app/trainings', 'Trainings', BookOpen], ['/app/experiences', 'Interview experiences', ScrollText], ['/app/mentors', 'Alumni mentors', Handshake], ['/app/messages', 'Messages', MessagesSquare, false, 'unread']]],
    ['You', [['/app/notices', 'Notices', Bell], ['/app/profile', 'Profile', UserCircle]]],
  ],
  ALUMNI: [
    ['Overview', [['/app', 'Dashboard', LayoutDashboard, true]]],
    ['Give back', [['/app/messages', 'Messages', MessagesSquare, false, 'unread'], ['/app/experiences', 'Interview experiences', ScrollText]]],
    ['You', [['/app/notices', 'Notices', Bell], ['/app/profile', 'Profile', UserCircle]]],
  ],
};

const ROLE_LABEL = { ADMIN: 'TnP Office', STUDENT: 'Student', ALUMNI: 'Alumni' };

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);              // mobile drawer
  const [collapsed, setCollapsed] = useState(() => {    // desktop sidebar
    try { return localStorage.getItem('pcms_sidebar') === 'collapsed'; } catch { return false; }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const menuRef = useRef(null);
  const [counts, setCounts] = useState({});
  const loc = useLocation();
  const nav = useNavigate();

  useEffect(() => { setOpen(false); setMenuOpen(false); }, [loc.pathname]);
  useEffect(() => {
    const close = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const toggleSidebar = () => {
    if (window.matchMedia('(max-width: 860px)').matches) { setOpen((o) => !o); return; }
    setCollapsed((c) => {
      try { localStorage.setItem('pcms_sidebar', c ? 'open' : 'collapsed'); } catch { /* ignore */ }
      return !c;
    });
  };
  const doLogout = () => {
    setConfirmLogout(false);
    try { sessionStorage.setItem('pcms_loggedout', '1'); } catch { /* ignore */ }
    logout();
    nav('/login', { replace: true });
  };
  useEffect(() => {
    const load = async () => {
      try {
        if (user.role === 'ADMIN') {
          const r = await api.get('/admin/accounts/pending');
          setCounts({ pending: r.data.length });
        } else {
          const r = await api.get('/messages/unread-count');
          setCounts({ unread: r.data.unread });
        }
      } catch { /* optional badge */ }
    };
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [user.role, loc.pathname]);

  const name = user.profile?.full_name || user.email;
  const current = NAV[user.role].flatMap(([, items]) => items).find(([to, , , end]) => (end ? loc.pathname === to : loc.pathname.startsWith(to)));

  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      {open && <div className="sidebar-backdrop" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand"><img src={logo} alt="" /><div><b>PlaceIQ</b><small>{ROLE_LABEL[user.role]}</small></div></div>
        {NAV[user.role].map(([group, items]) => (
          <div key={group}>
            <div className="nav-label">{group}</div>
            {items.map(([to, label, Icon, end, badge]) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <Icon />{label}{badge && counts[badge] > 0 && <span className="nav-badge">{counts[badge]}</span>}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="sidebar-foot">
          <Avatar name={name} />
          <div className="who"><b>{name}</b><span>{user.email}</span></div>
          <button className="btn ghost icon-btn" style={{ color: '#c9cfdf' }} title="Log out" aria-label="Log out"
            onClick={() => setConfirmLogout(true)}><LogOut /></button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn ghost icon-btn" onClick={toggleSidebar} aria-label={collapsed ? 'Show menu' : 'Hide menu'} title={collapsed ? 'Show menu' : 'Hide menu'}><Menu /></button>
          <span className="crumb">{ROLE_LABEL[user.role]} / <b style={{ color: 'var(--ink)' }}>{current?.[1] || 'Detail'}</b></span>
          <span className="spacer" />
          <span className="small muted hide-sm">{new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span>
          <div className="user-menu" ref={menuRef}>
            <button className="user-btn" onClick={() => setMenuOpen((m) => !m)} aria-haspopup="menu" aria-expanded={menuOpen}>
              <Avatar name={name} size={30} /><span className="hide-sm">{name.split(' ').find((w) => !w.endsWith('.')) || name}</span><ChevronDown size={15} />
            </button>
            {menuOpen && (
              <div className="menu" role="menu">
                <div className="menu-head"><b>{name}</b><span>{user.email}</span></div>
                {user.role !== 'ADMIN' && <NavLink to="/app/profile" className="menu-item" role="menuitem"><UserCircle size={16} /> My profile</NavLink>}
                <button className="menu-item danger" role="menuitem" onClick={() => { setMenuOpen(false); setConfirmLogout(true); }}><LogOut size={16} /> Log out</button>
              </div>
            )}
          </div>
        </header>
        <main className="content"><Outlet /></main>
      </div>
      <Modal open={confirmLogout} onClose={() => setConfirmLogout(false)} title="Log out?"
        footer={<><button className="btn" onClick={() => setConfirmLogout(false)}>Cancel</button><button className="btn primary" onClick={doLogout}><LogOut /> Log out</button></>}>
        <p>You will need to sign in again to access your account.</p>
      </Modal>
    </div>
  );
}
