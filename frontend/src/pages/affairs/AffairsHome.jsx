import { useState } from 'react';
import api from '../../api/axios';
import { Alert, Field } from '../../components/ui';
import { Tabs } from '../../components/ds';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { errorText } from '../../utils/format';
import Audit from '../student/Audit';
import Billing from '../student/Billing';
import Radar from '../advisor/Radar';

export default function AffairsHome() {
  const { t, pick } = useLanguage();
  const summary = useFetch('/features/affairs/summary');
  const apps = useFetch('/features/admissions?status=pending');
  const [tab, setTab] = useState('admissions');
  const [studentId, setStudentId] = useState('');
  const [lookup, setLookup] = useState('');
  const [msg, setMsg] = useState(null);
  const [password, setPassword] = useState(null);
  const [pay, setPay] = useState({ amount: '', method: 'cash' });

  async function review(id, status, override = false) {
    setMsg(null);
    setPassword(null);
    try {
      const response = await api.post(`/features/admissions/${id}/review`, { status, override });
      if (response.data.password) setPassword(response.data);
      setMsg({ type: 'success', text: t('feat.saved') });
      apps.reload();
      summary.reload();
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    }
  }

  return (
    <div className="stack">
      <section className="card">
        <h2 className="m0">{t('feat.affairs')}</h2>
        <div className="grid-3">
          <p><span className="muted">{t('feat.pending')}</span><br /><strong>{summary.data?.pendingApplications ?? '—'}</strong></p>
          <p><span className="muted">{t('feat.holds')}</span><br /><strong>{summary.data?.holds ?? '—'}</strong></p>
          <p><span className="muted">{t('feat.openInvoices')}</span><br /><strong>{summary.data?.openInvoices ?? '—'}</strong></p>
        </div>
        <Tabs tabs={[
          { id: 'admissions', label: t('feat.admissions') },
          { id: 'audit', label: t('feat.audit') },
          { id: 'billing', label: t('feat.billing') },
          { id: 'radar', label: t('feat.radar') },
        ]} value={tab} onChange={setTab} />
        <Alert type={msg?.type}>{msg?.text}</Alert>
        {password && <Alert type="success">{password.student_code} / {password.password}</Alert>}
      </section>
      {tab === 'admissions' && (
        <section className="card">
          {(apps.data || []).map((app) => (
            <article key={app.id} className="choice">
              <strong>{pick(app.full_name_ar, app.full_name_en)}</strong>
              <div className="muted">{app.email} · {app.program_code} · {app.qualification_score ?? '—'} · {(app.documents || []).join(', ') || t('feat.noDocs')}</div>
              <div className="row">
                <button className="b b-primary" onClick={() => review(app.id, 'accepted')}>{t('feat.accept')}</button>
                <button className="b b-ghost" onClick={() => review(app.id, 'accepted', true)}>{t('feat.override')}</button>
                <button className="b b-ghost" onClick={() => review(app.id, 'rejected')}>{t('feat.reject')}</button>
              </div>
            </article>
          ))}
          {(apps.data || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
        </section>
      )}
      {tab === 'audit' && (
        <section className="card">
          <Field label={t('feat.studentId')}>
            <input dir="ltr" value={studentId} onChange={(event) => setStudentId(event.target.value)} />
          </Field>
          <button className="b b-primary" onClick={() => setLookup(studentId)}>{t('feat.open')}</button>
          {lookup && <div className="gap-top"><Audit studentId={lookup} /></div>}
        </section>
      )}
      {tab === 'billing' && (
        <section className="stack">
          <div className="card">
            <Field label={t('feat.studentId')}><input dir="ltr" value={studentId} onChange={(event) => setStudentId(event.target.value)} /></Field>
            <button className="b b-ghost" onClick={() => setLookup(studentId)}>{t('feat.open')}</button>
            <div className="grid-2 gap-top">
              <Field label={t('feat.amount')}><input value={pay.amount} onChange={(event) => setPay({ ...pay, amount: event.target.value })} /></Field>
              <Field label={t('feat.method')}>
                <select value={pay.method} onChange={(event) => setPay({ ...pay, method: event.target.value })}>
                  <option value="cash">cash</option>
                  <option value="transfer">transfer</option>
                </select>
              </Field>
            </div>
            <button className="b b-primary" disabled={!lookup} onClick={async () => {
              try {
                await api.post(`/features/billing/${lookup}/payments`, { amount: Number(pay.amount), method: pay.method });
                setMsg({ type: 'success', text: t('feat.saved') });
              } catch (error) {
                setMsg({ type: 'error', text: errorText(error, t) });
              }
            }}>{t('feat.recordPayment')}</button>
            <button className="b b-ghost" disabled={!lookup} onClick={async () => {
              try {
                await api.put(`/features/billing/${lookup}/hold`, { blocks_registration: true, hides_results: false, reason: 'Unpaid tuition' });
                setMsg({ type: 'success', text: t('feat.saved') });
              } catch (error) {
                setMsg({ type: 'error', text: errorText(error, t) });
              }
            }}>{t('feat.setHold')}</button>
          </div>
          {lookup && <Billing studentId={lookup} />}
        </section>
      )}
      {tab === 'radar' && <Radar />}
    </div>
  );
}
