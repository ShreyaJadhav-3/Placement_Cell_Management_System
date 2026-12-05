import { useState } from 'react';
import { api, errMsg } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { Avatar, Card, ErrorBox, Field, PageHeader, useToast } from '../../components/ui';

export default function AlumniProfile() {
  const { user, refresh } = useAuth();
  const p = user.profile;
  const [v, setV] = useState({ current_company: p.current_company, designation: p.designation, experience_years: p.experience_years, city: p.city || '', linkedin_url: p.linkedin_url || '', bio: p.bio || '', open_to_mentor: p.open_to_mentor });
  const [err, setErr] = useState('');
  const toast = useToast();
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async () => {
    setErr('');
    try { await api.patch('/alumni/me', v); await refresh(); toast.success('Profile updated'); } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <>
      <PageHeader title="My alumni profile" />
      <div className="grid g-1-2">
        <Card><div className="row" style={{ gap: 14 }}><Avatar name={p.full_name} size={56} /><div><h2>{p.full_name}</h2><div className="small muted">{p.dept_name} · {p.passout_year}</div><div className="small muted">{user.email}</div></div></div></Card>
        <Card title="Career & mentoring">
          <div className="form-grid">
            <Field label="Company"><input className="input" value={v.current_company} onChange={set('current_company')} /></Field>
            <Field label="Designation"><input className="input" value={v.designation} onChange={set('designation')} /></Field>
            <Field label="Experience (years)"><input className="input" type="number" step="0.5" value={v.experience_years} onChange={set('experience_years')} /></Field>
            <Field label="City"><input className="input" value={v.city} onChange={set('city')} /></Field>
            <Field label="LinkedIn" full><input className="input" value={v.linkedin_url} onChange={set('linkedin_url')} /></Field>
            <Field label="Short bio" full help="Shown to students on the mentors page"><textarea className="input" value={v.bio} onChange={set('bio')} /></Field>
            <Field label="Mentoring" full><label className="checkbox"><input type="checkbox" checked={v.open_to_mentor} onChange={set('open_to_mentor')} /> I'm open to messages from students</label></Field>
          </div>
          <div className="mt"><ErrorBox error={err} /></div>
          <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={save}>Save</button></div>
        </Card>
      </div>
    </>
  );
}
