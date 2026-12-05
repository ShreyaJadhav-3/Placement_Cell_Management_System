import { useEffect, useState } from 'react';
import { Lock, Plus, X } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { useAuth } from '../../context/AuthContext';
import { fmtDate, title } from '../../lib/format';
import { Avatar, Badge, Card, ErrorBox, Field, PageHeader, useToast } from '../../components/ui';

export default function StudentProfile() {
  const { user, refresh } = useAuth();
  const p = user.profile;
  const [form, setForm] = useState({ phone: p.phone || '', city: p.city || '', state: p.state || '', pincode: p.pincode || '', resume_url: p.resume_url || '', linkedin_url: p.linkedin_url || '', middle_name: p.middle_name || '' });
  const [err, setErr] = useState('');
  const { data: allSkills } = useFetch('/students/skills');
  const { data: mySkills, reload } = useFetch('/students/me/skills');
  const [skills, setSkills] = useState([]);
  const [pick, setPick] = useState('');
  const toast = useToast();
  useEffect(() => { if (mySkills) setSkills(mySkills.map(({ skill_id, skill_name, proficiency }) => ({ skill_id, skill_name, proficiency }))); }, [mySkills]);

  const save = async () => {
    setErr('');
    try { await api.patch('/students/me', form); await refresh(); toast.success('Profile saved'); } catch (e) { setErr(errMsg(e)); }
  };
  const saveSkills = async () => {
    try { await api.put('/students/me/skills', { skills: skills.map(({ skill_id, proficiency }) => ({ skill_id, proficiency: Number(proficiency) })) }); reload(); refresh(); toast.success('Skills saved'); }
    catch (e) { toast.error(errMsg(e)); }
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <PageHeader title="My profile" />
      <div className="grid g-1-2">
        <div className="stack">
          <Card>
            <div className="row" style={{ gap: 14 }}><Avatar name={p.full_name} size={56} /><div><h2>{p.full_name}</h2><div className="small muted">{p.roll_no} · {user.email}</div><div className="row mt-sm"><Badge value={p.placement_status} /></div></div></div>
          </Card>
          <Card title="Academic record" actions={<span className="small muted row" style={{ gap: 4 }}><Lock size={13} /> TnP only</span>}>
            <dl className="kv">
              <dt>Department</dt><dd>{p.dept_name}</dd><dt>Batch</dt><dd>{p.batch_year}</dd>
              <dt>CGPA</dt><dd>{p.cgpa}</dd><dt>Active backlogs</dt><dd>{p.active_backlogs}</dd>
              <dt>10th</dt><dd>{p.tenth_percent}%</dd><dt>{p.twelfth_percent != null ? '12th' : 'Diploma'}</dt><dd>{p.twelfth_percent ?? p.diploma_percent}%</dd>
              <dt>Date of birth</dt><dd>{fmtDate(p.dob)} · age {p.age}</dd><dt>Gender</dt><dd>{title(p.gender)}</dd>
            </dl>
            <p className="tiny muted mt">Found a mistake? Contact the TnP office to update your academic record.</p>
          </Card>
        </div>
        <div className="stack">
          <Card title="Contact & links">
            <div className="form-grid">
              <Field label="Middle name"><input className="input" value={form.middle_name} onChange={set('middle_name')} /></Field>
              <Field label="Mobile"><input className="input" value={form.phone} onChange={set('phone')} /></Field>
              <Field label="City"><input className="input" value={form.city} onChange={set('city')} /></Field>
              <Field label="State"><input className="input" value={form.state} onChange={set('state')} /></Field>
              <Field label="PIN code"><input className="input" value={form.pincode} onChange={set('pincode')} /></Field>
              <Field label="LinkedIn"><input className="input" value={form.linkedin_url} onChange={set('linkedin_url')} /></Field>
              <Field label="Resume link" full help="Google Drive / OneDrive link to a one-page PDF. Companies receive this link."><input className="input" value={form.resume_url} onChange={set('resume_url')} /></Field>
            </div>
            <div className="mt"><ErrorBox error={err} /></div>
            <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={save}>Save</button></div>
          </Card>
          <Card title="Skills">
            <div className="stack" style={{ gap: 8 }}>
              {skills.map((s) => (
                <div key={s.skill_id} className="row">
                  <span style={{ flex: 1 }} className="strong">{s.skill_name}</span>
                  <select className="input" style={{ width: 150 }} value={s.proficiency} onChange={(e) => setSkills((k) => k.map((x) => (x.skill_id === s.skill_id ? { ...x, proficiency: e.target.value } : x)))}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{['Beginner', 'Basic', 'Intermediate', 'Advanced', 'Expert'][n - 1]}</option>)}
                  </select>
                  <button className="btn ghost icon-btn" onClick={() => setSkills((k) => k.filter((x) => x.skill_id !== s.skill_id))} aria-label="Remove"><X /></button>
                </div>
              ))}
              <div className="row">
                <select className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
                  <option value="">Add a skill…</option>
                  {allSkills?.filter((s) => !skills.some((k) => k.skill_id === s.skill_id)).map((s) => <option key={s.skill_id} value={s.skill_id}>{s.skill_name} ({title(s.category)})</option>)}
                </select>
                <button className="btn" disabled={!pick} onClick={() => { const s = allSkills.find((x) => x.skill_id === Number(pick)); setSkills((k) => [...k, { skill_id: s.skill_id, skill_name: s.skill_name, proficiency: 3 }]); setPick(''); }}><Plus /> Add</button>
              </div>
            </div>
            <div className="row mt" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={saveSkills}>Save skills</button></div>
          </Card>
        </div>
      </div>
    </>
  );
}
