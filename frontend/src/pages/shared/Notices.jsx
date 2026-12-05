import { useState } from 'react';
import { Bell, Pin, Plus, Trash2 } from 'lucide-react';
import { api, errMsg } from '../../lib/api';
import { useFetch } from '../../lib/useFetch';
import { useAuth } from '../../context/AuthContext';
import { fmtDate, timeAgo, title } from '../../lib/format';
import { Badge, Empty, ErrorBox, Field, Loading, Modal, PageHeader, useForm, useToast } from '../../components/ui';

export default function Notices() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const { data, loading, error, reload } = useFetch('/notices');
  const { data: depts } = useFetch(isAdmin ? '/public/departments' : null);
  const [open, setOpen] = useState(false);
  const f = useForm({ audience: 'STUDENT', is_pinned: false, dept_id: '' });
  const [err, setErr] = useState('');
  const toast = useToast();

  const post = async () => {
    try {
      await api.post('/notices', { ...f.values, dept_id: f.values.dept_id || null });
      setOpen(false); f.setValues({ audience: 'STUDENT', is_pinned: false, dept_id: '' }); reload(); toast.success('Notice posted');
    } catch (e) { setErr(errMsg(e)); }
  };
  const del = async (n) => { if (confirm('Delete this notice?')) { await api.delete(`/notices/${n.notice_id}`); reload(); } };

  return (
    <>
      <PageHeader title="Notice board" subtitle={isAdmin ? 'Target students, alumni or a single department.' : 'Announcements from the TnP office.'}
        actions={isAdmin && <button className="btn primary" onClick={() => setOpen(true)}><Plus /> Post notice</button>} />
      {loading ? <Loading /> : error ? <ErrorBox error={error} /> : !data.length ? <Empty icon={Bell} title="No notices" /> : (
        <div className="stack" style={{ maxWidth: 860 }}>
          {data.map((n) => (
            <div key={n.notice_id} className="card card-pad" style={{ borderLeft: n.is_pinned ? '3px solid var(--accent)' : undefined }}>
              <div className="row between wrap">
                <h3 className="row">{n.is_pinned && <Pin size={15} color="var(--accent)" />}{n.title}</h3>
                <div className="row">
                  {isAdmin && <><Badge color="indigo">{title(n.audience)}</Badge>{n.dept_code && <Badge color="gray">{n.dept_code}</Badge>}</>}
                  {!isAdmin && n.dept_code && <Badge color="gray">{n.dept_code} only</Badge>}
                  {isAdmin && <button className="btn ghost icon-btn" onClick={() => del(n)} aria-label="Delete"><Trash2 size={15} /></button>}
                </div>
              </div>
              <p className="mt-sm" style={{ color: 'var(--ink-2)', whiteSpace: 'pre-wrap' }}>{n.body}</p>
              <div className="tiny muted mt-sm">{n.posted_by_name || 'TnP Office'} · {timeAgo(n.posted_at)}{n.expires_at ? ` · until ${fmtDate(n.expires_at)}` : ''}</div>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Post a notice" footer={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" onClick={post}>Post</button></>}>
        <div className="form-grid">
          <Field label="Title" full><input className="input" {...f.bind('title')} /></Field>
          <Field label="Message" full><textarea className="input" {...f.bind('body')} /></Field>
          <Field label="Audience"><select className="input" {...f.bind('audience')}><option value="ALL">Everyone</option><option value="STUDENT">Students</option><option value="ALUMNI">Alumni</option></select></Field>
          <Field label="Department"><select className="input" {...f.bind('dept_id')}><option value="">All departments</option>{depts?.map((d) => <option key={d.dept_id} value={d.dept_id}>{d.dept_code}</option>)}</select></Field>
          <Field label="Show until"><input className="input" type="date" {...f.bind('expires_at')} /></Field>
          <Field label="Pin"><label className="checkbox"><input type="checkbox" {...f.bind('is_pinned', { type: 'checkbox' })} /> Pin to top</label></Field>
        </div>
        <div className="mt"><ErrorBox error={err} /></div>
      </Modal>
    </>
  );
}
