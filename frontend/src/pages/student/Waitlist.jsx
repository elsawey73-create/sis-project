import { useState } from 'react';
import api from '../../api/axios';
import { Alert, Field, Tag } from '../../components/ui';
import { useFeedback } from '../../context/FeedbackContext';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { isNativeApp } from '../../native/platform';
import { errorText } from '../../utils/format';

export default function Waitlist() {
  const { t, pick } = useLanguage();
  const query = useFetch('/features/waitlist/me');
  const options = useFetch('/features/schedules/options');
  const { toast } = useFeedback();
  const [offeringId, setOfferingId] = useState('');
  const [mine, setMine] = useState('');
  const [theirs, setTheirs] = useState('');
  const [msg, setMsg] = useState(null);
  const card = isNativeApp() ? 'native-card' : 'card';

  async function act(fn, ok) {
    setMsg(null);
    try {
      await fn();
      setMsg({ type: 'success', text: t(ok) });
      toast({ type: 'success', message: t(ok) });
      query.reload();
    } catch (error) {
      const text = errorText(error, t);
      setMsg({ type: 'error', text });
      toast({ type: 'error', message: text });
    }
  }

  const sections = (options.data?.courses || []).flatMap((course) => course.sections.map((section) => ({
    ...section, code: course.code, name_ar: course.name_ar, name_en: course.name_en,
  })));

  return (
    <div className={isNativeApp() ? 'native-stack' : 'stack'}>
      <section className={card}>
        <h2 className="m0">{t('feat.waitlist')}</h2>
        <Alert type={msg?.type}>{msg?.text}</Alert>
        <Field label={t('nav.offerings')}>
          <select value={offeringId} onChange={(event) => setOfferingId(event.target.value)}>
            <option value="">{t('feat.choose')}</option>
            {sections.filter((section) => section.seats <= 0).map((section) => (
              <option key={section.offeringId} value={section.offeringId}>{section.code} / {section.section}</option>
            ))}
          </select>
        </Field>
        <button className="b b-primary" disabled={!offeringId} onClick={() => act(() => api.post('/features/waitlist', { offering_id: Number(offeringId) }), 'feat.joined')}>{t('feat.join')}</button>
        {(query.data?.queue || []).map((row) => (
          <div key={row.id} className="choice">
            <strong>{row.code}</strong> {pick(row.name_ar, row.name_en)} / {row.section}
            <div><Tag kind={row.status === 'offered' ? 'ok' : 'muted'}>{t('feat.wait.' + row.status)}</Tag></div>
            {row.status === 'offered' && (
              <button className="b b-primary" onClick={() => act(() => api.post(`/features/waitlist/${row.id}/accept`), 'reg.done')}>{t('feat.acceptOffer')}</button>
            )}
          </div>
        ))}
      </section>
      <section className={card}>
        <h3 className="m0">{t('feat.swap')}</h3>
        <p className="muted">{t('feat.swapLead')}</p>
        <div className="grid-2">
          <Field label={t('feat.myEnrollment')}><input dir="ltr" value={mine} onChange={(event) => setMine(event.target.value)} /></Field>
          <Field label={t('feat.theirEnrollment')}><input dir="ltr" value={theirs} onChange={(event) => setTheirs(event.target.value)} /></Field>
        </div>
        <button className="b b-ghost" disabled={!mine || !theirs} onClick={() => act(() => api.post('/features/swaps', { enrollment_id: Number(mine), their_enrollment_id: Number(theirs) }), 'feat.swapSent')}>{t('feat.requestSwap')}</button>
        {(query.data?.swaps || []).map((swap) => (
          <div key={swap.id} className="choice">
            <div>{swap.code} · {pick(swap.from_ar, swap.from_en)} → {pick(swap.to_ar, swap.to_en)}</div>
            <Tag>{t('feat.wait.' + swap.status)}</Tag>
            {swap.status === 'pending' && (
              <div className="row">
                <button className="b b-primary" onClick={() => act(() => api.post(`/features/swaps/${swap.id}`, { accept: true }), 'feat.swapDone')}>{t('asst.confirm')}</button>
                <button className="b b-ghost" onClick={() => act(() => api.post(`/features/swaps/${swap.id}`, { accept: false }), 'feat.swapRejected')}>{t('feat.reject')}</button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
