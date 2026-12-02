import { useState } from 'react';
import api from '../../api/axios';
import { Alert, Field } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { errorText } from '../../utils/format';

const emptyBands = [
  { minGpa: '', max: 18 },
  { minGpa: 0, max: 14 },
  { minGpa: 2, max: 18 },
  { minGpa: 3, max: 21 },
];

export default function Regulations() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const canEdit = user?.role === 'admin';
  const query = useFetch('/features/regulations');
  const active = (query.data || []).find((row) => row.active) || query.data?.[0];
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const value = form || (active ? {
    id: active.id,
    title: active.title,
    body: active.body,
    minCredits: active.limits.minCredits ?? 12,
    retakePolicy: active.limits.retakePolicy || 'replace',
    absenceWarnPct: active.limits.absenceWarnPct ?? 15,
    absenceDeprivePct: active.limits.absenceDeprivePct ?? 25,
    withdrawalDeadline: active.limits.withdrawalDeadline || '',
    excusedWithdrawalDeadline: active.limits.excusedWithdrawalDeadline || '',
    offerHours: active.limits.offerHours ?? 24,
    minScore: active.limits.minScore ?? 60,
    creditBands: active.limits.creditBands || emptyBands,
  } : {
    title: 'Undergraduate academic regulation',
    body: '',
    minCredits: 12,
    retakePolicy: 'replace',
    absenceWarnPct: 15,
    absenceDeprivePct: 25,
    withdrawalDeadline: '',
    excusedWithdrawalDeadline: '',
    offerHours: 24,
    minScore: 60,
    creditBands: emptyBands,
  });

  async function save(event) {
    event.preventDefault();
    setMsg(null);
    const limits = {
      minCredits: Number(value.minCredits),
      retakePolicy: value.retakePolicy,
      absenceWarnPct: Number(value.absenceWarnPct),
      absenceDeprivePct: Number(value.absenceDeprivePct),
      withdrawalDeadline: value.withdrawalDeadline || null,
      excusedWithdrawalDeadline: value.excusedWithdrawalDeadline || null,
      offerHours: Number(value.offerHours),
      minScore: Number(value.minScore),
      creditBands: value.creditBands.map((band) => ({
        minGpa: band.minGpa === '' || band.minGpa == null ? null : Number(band.minGpa),
        max: Number(band.max),
      })),
    };
    try {
      await api.post('/features/regulations', { id: value.id, title: value.title, body: value.body, limits, active: true });
      setMsg({ type: 'success', text: t('feat.saved') });
      setForm(null);
      query.reload();
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    }
  }

  const set = (key) => (event) => setForm({ ...value, [key]: event.target.value });
  return (
    <form className="card" onSubmit={save}>
      <h2 className="m0">{t('feat.regulations')}</h2>
      <p className="muted">{t('feat.regLead')}</p>
      <Alert type={msg?.type}>{msg?.text}</Alert>
      <Field label={t('feat.title')}><input required value={value.title} onChange={set('title')} /></Field>
      <Field label={t('feat.body')}><textarea required rows={6} value={value.body} onChange={set('body')} /></Field>
      <div className="grid-3">
        <Field label={t('feat.minCredits')}><input type="number" value={value.minCredits} onChange={set('minCredits')} /></Field>
        <Field label={t('feat.retake')}>
          <select value={value.retakePolicy} onChange={set('retakePolicy')}>
            <option value="replace">{t('feat.replace')}</option>
            <option value="average">{t('feat.average')}</option>
          </select>
        </Field>
        <Field label={t('feat.offerHours')}><input type="number" value={value.offerHours} onChange={set('offerHours')} /></Field>
        <Field label={t('feat.warnPct')}><input type="number" value={value.absenceWarnPct} onChange={set('absenceWarnPct')} /></Field>
        <Field label={t('feat.deprivePct')}><input type="number" value={value.absenceDeprivePct} onChange={set('absenceDeprivePct')} /></Field>
        <Field label={t('feat.minScore')}><input type="number" value={value.minScore} onChange={set('minScore')} /></Field>
        <Field label={t('feat.withdrawBy')}><input type="date" value={String(value.withdrawalDeadline || '').slice(0, 10)} onChange={set('withdrawalDeadline')} /></Field>
        <Field label={t('feat.excusedBy')}><input type="date" value={String(value.excusedWithdrawalDeadline || '').slice(0, 10)} onChange={set('excusedWithdrawalDeadline')} /></Field>
      </div>
      <h3>{t('feat.bands')}</h3>
      {value.creditBands.map((band, index) => (
        <div key={index} className="grid-2">
          <Field label={t('feat.minGpa')}>
            <input value={band.minGpa ?? ''} onChange={(event) => {
              const creditBands = value.creditBands.map((item, itemIndex) => itemIndex === index ? { ...item, minGpa: event.target.value } : item);
              setForm({ ...value, creditBands });
            }} />
          </Field>
          <Field label={t('feat.maxHours')}>
            <input type="number" value={band.max} onChange={(event) => {
              const creditBands = value.creditBands.map((item, itemIndex) => itemIndex === index ? { ...item, max: Number(event.target.value) } : item);
              setForm({ ...value, creditBands });
            }} />
          </Field>
        </div>
      ))}
      {canEdit && <button className="b b-primary gap-top">{t('feat.save')}</button>}
    </form>
  );
}
