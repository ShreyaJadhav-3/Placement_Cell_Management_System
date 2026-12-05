import { useState } from 'react';
import { Building2, Globe, Mail, Phone, Plus, Trash2, UserPlus } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { lpa, title } from '../../lib/format';
import CompanyLogo from '../../components/CompanyLogo';
import { Badge, Card, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useForm, useToast } from '../../components/ui';

const TYPES = ['PRODUCT', 'SERVICE', 'STARTUP', 'CORE', 'CONSULTING', 'BFSI'];

function CompanyForm({ initial, onClose, onSaved }) {
  const f = useForm(initial || { company_type: 'PRODUCT', contacts: [{ contact_name: '', designation: 'Campus Recruiter', email: '', phone: '' }] });
  const [err, setErr] = useState('');
  const save = async () => {
    try {
      const body = { ...f.values, contacts: (f.values.contacts || []).filter((c) => c.contact_name) };
      if (initial?.company_id) await api.put(`/companies/${initial.company_id}`, body); else await api.post('/companies', body);
      onSaved();
    } catch (e) { setErr(errMsg(e)); }
  };
  const setC = (k, v) => f.set('contacts', [{ ...f.values.contacts[0], [k]: v }]);
  return (
    <Modal open onClose={onClose} title={initial ? 'Edit company' : 'Add company'} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="form-grid">
        <Field label="Company name" full><input className="input" {...f.bind('company_name')} /></Field>
        <Field label="Industry"><input className="input" {...f.bind('industry')} /></Field>
        <Field label="Type"><select className="input" {...f.bind('company_type')}>{TYPES.map((t) => <option key={t} value={t}>{title(t)}</option>)}</select></Field>
        <Field label="Website"><input className="input" type="url" {...f.bind('website')} /></Field>
        <Field label="Headquarters"><input className="input" {...f.bind('hq_city')} /></Field>
        <Field label="About" full><textarea className="input" {...f.bind('description')} /></Field>
        {!initial && <>
          <Field label="HR contact name"><input className="input" value={f.values.contacts[0].contact_name} onChange={(e) => setC('contact_name', e.target.value)} /></Field>
          <Field label="HR email"><input className="input" value={f.values.contacts[0].email} onChange={(e) => setC('email', e.target.value)} /></Field>
        </>}
      </div>
      <div className="mt"><ErrorBox error={err} /></div>
    </Modal>
  );
}

function ContactForm({ company, onClose, onSaved }) {
  const f = useForm({});
  const [err, setErr] = useState('');
  const save = async () => {
    try { await api.post(`/companies/${company.company_id}/contacts`, f.values); onSaved(); } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <Modal open onClose={onClose} title={`Add contact · ${company.company_name}`} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Add</button></>}>
      <div className="form-grid">
        <Field label="Name"><input className="input" {...f.bind('contact_name')} /></Field>
        <Field label="Designation"><input className="input" {...f.bind('designation')} /></Field>
        <Field label="Email"><input className="input" {...f.bind('email')} /></Field>
        <Field label="Phone"><input className="input" {...f.bind('phone')} /></Field>
      </div>
      <div className="mt"><ErrorBox error={err} /></div>
    </Modal>
  );
}

export default function Companies() {
  const { data, loading, error, reload } = useFetch('/companies');
  const [edit, setEdit] = useState(null);
  const [contactFor, setContactFor] = useState(null);
  const [q, setQ] = useState('');
  const toast = useToast();

  const del = async (c) => {
    if (!confirm(`Delete ${c.company_name}?`)) return;
    try { await api.delete(`/companies/${c.company_id}`); toast.success('Company deleted'); reload(); } catch (e) { toast.error(errMsg(e)); }
  };
  const delContact = async (c, no) => {
    await api.delete(`/companies/${c.company_id}/contacts/${no}`); reload();
  };

  const list = (data || []).filter((c) => !q || c.company_name.toLowerCase().includes(q.toLowerCase()) || c.industry.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHeader title="Companies" subtitle="Recruiters and their HR contacts."
        actions={<button className="btn primary" onClick={() => setEdit({})}><Plus /> Add company</button>} />
      <div className="row mb"><input className="input" style={{ maxWidth: 320 }} placeholder="Search company or industry" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : list.length === 0 ? <Empty icon={Building2} title="No companies" /> : (
        <div className="grid g3">
          {list.map((c) => (
            <div key={c.company_id} className="card card-pad stack" style={{ gap: 10 }}>
              <div className="row between">
                <div className="row"><CompanyLogo name={c.company_name} website={c.website} size={40} /><div><h3>{c.company_name}</h3><div className="small muted">{c.industry} · {c.hq_city || '—'}</div></div></div>
                <Badge value={c.company_type} color="indigo">{title(c.company_type)}</Badge>
              </div>
              <div className="row small" style={{ gap: 18 }}>
                <span><b>{c.drives}</b> <span className="muted">drives</span></span>
                <span><b>{c.offers}</b> <span className="muted">offers</span></span>
                <span><b>{lpa(c.highest_ctc)}</b> <span className="muted">top</span></span>
              </div>
              <div className="divider" style={{ margin: '2px 0' }} />
              {c.contacts.map((ct) => (
                <div key={ct.contact_no} className="row small">
                  <span className="badge plain gray">#{ct.contact_no}</span>
                  <div style={{ flex: 1, minWidth: 0 }}><b>{ct.contact_name}</b> <span className="muted">· {ct.designation}</span>
                    <div className="muted row" style={{ gap: 10 }}>{ct.email && <span className="row" style={{ gap: 3 }}><Mail size={12} />{ct.email}</span>}{ct.phone && <span className="row" style={{ gap: 3 }}><Phone size={12} />{ct.phone}</span>}</div></div>
                  <button className="btn ghost icon-btn" onClick={() => delContact(c, ct.contact_no)} aria-label="Remove contact"><Trash2 size={14} /></button>
                </div>
              ))}
              <div className="row" style={{ marginTop: 'auto' }}>
                <button className="btn sm" onClick={() => setContactFor(c)}><UserPlus /> Contact</button>
                <button className="btn sm" onClick={() => setEdit(c)}>Edit</button>
                {c.website && <a className="btn sm ghost" href={c.website} target="_blank" rel="noreferrer"><Globe /></a>}
                <span style={{ flex: 1 }} />
                <button className="btn sm danger" onClick={() => del(c)} title="Delete company"><Trash2 /></button>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <CompanyForm initial={edit.company_id ? edit : null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); toast.success('Saved'); }} />}
      {contactFor && <ContactForm company={contactFor} onClose={() => setContactFor(null)} onSaved={() => { setContactFor(null); reload(); }} />}
    </>
  );
}
