import { useState } from 'react';
import api from '../../api/axios';
import { Alert, Field, Tag } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { isNativeApp } from '../../native/platform';
import { errorText, hhmm } from '../../utils/format';

const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

export default function Builder() {
  const { t, pick } = useLanguage();
  const options = useFetch('/features/schedules/options');
  const [picked, setPicked] = useState([]);
  const [prefs, setPrefs] = useState({ noBefore: '09:00', freeDay: '', maxGapMinutes: 120 });
  const [plans, setPlans] = useState([]);
  const [pending, setPending] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const card = isNativeApp() ? 'native-card' : 'card';

  function toggle(id) {
    setPicked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function build(event) {
    event.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const response = await api.post('/features/schedules/build', { courseIds: picked, ...prefs, maxGapMinutes: Number(prefs.maxGapMinutes) });
      setPlans(response.data.schedules || []);
      if (!response.data.schedules?.length) setMsg({ type: 'error', text: t('feat.noSchedule') });
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    setBusy(true);
    try {
      await api.post('/features/schedules/commit', { offeringIds: pending.sections.map((section) => section.offeringId), confirm: true });
      setMsg({ type: 'success', text: t('reg.done') });
      setPending(null);
      setPlans([]);
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={isNativeApp() ? 'native-stack' : 'stack'}>
      <form className={card} onSubmit={build}>
        <h2 className="m0">{t('feat.builder')}</h2>
        <p className="muted">{t('feat.builderLead')} {options.data ? `· ${t('feat.cap')} ${options.data.maxCredits}` : ''}</p>
        <Alert type={msg?.type}>{msg?.text}</Alert>
        <div className="grid-3">
          <Field label={t('feat.noBefore')}><input type="time" value={prefs.noBefore} onChange={(event) => setPrefs({ ...prefs, noBefore: event.target.value })} /></Field>
          <Field label={t('feat.freeDay')}>
            <select value={prefs.freeDay} onChange={(event) => setPrefs({ ...prefs, freeDay: event.target.value })}>
              <option value="">{t('feat.anyDay')}</option>
              {DAYS.map((day) => <option key={day} value={day}>{t('day.' + day)}</option>)}
            </select>
          </Field>
          <Field label={t('feat.maxGap')}><input type="number" min="0" value={prefs.maxGapMinutes} onChange={(event) => setPrefs({ ...prefs, maxGapMinutes: event.target.value })} /></Field>
        </div>
        <div className="gap-top">
          {(options.data?.courses || []).map((course) => (
            <label key={course.courseId} className="checkline">
              <input type="checkbox" checked={picked.includes(course.courseId)} onChange={() => toggle(course.courseId)} />
              <span><strong>{course.code}</strong> {pick(course.name_ar, course.name_en)} · {course.credits}</span>
            </label>
          ))}
        </div>
        <button className="b b-primary gap-top" disabled={busy || !picked.length}>{t('feat.build')}</button>
      </form>
      {plans.map((plan, index) => (
        <article key={index} className={card}>
          <div className="row between">
            <strong>#{index + 1} · {plan.score}</strong>
            <span>{plan.credits} {t('col.credits')}</span>
          </div>
          {plan.sections.map((section) => (
            <p key={section.offeringId} className="m0">{section.code} / {section.section} · {section.meetings.map((meeting) => `${t('day.' + meeting.day)} ${hhmm(meeting.start)}`).join(' · ')}</p>
          ))}
          {plan.reasons?.length > 0 && <p className="muted small">{plan.reasons.map((reason) => reason.code).join(', ')}</p>}
          <button type="button" className="b b-primary" onClick={() => setPending(plan)}>{t('feat.useSchedule')}</button>
        </article>
      ))}
      {pending && (
        <section className={card}>
          <h3 className="m0">{t('feat.confirmSchedule')}</h3>
          <p>{pending.sections.map((section) => section.code).join(', ')}</p>
          <div className="row">
            <button className="b b-primary" disabled={busy} onClick={commit}>{t('asst.confirm')}</button>
            <button className="b b-ghost" onClick={() => setPending(null)}>{t('common.cancel')}</button>
          </div>
        </section>
      )}
      {options.error && <Tag kind="err">{errorText(options.error, t)}</Tag>}
    </div>
  );
}
