import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axios';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading, Tag } from '../../components/ui';

export default function AdvisorHome() {
  const { t, pick } = useLanguage();
  const students = useFetch('/advisor/students');
  const pending = useFetch('/advisor/registrations');
  const [msg, setMsg] = useState('');
  async function decide(id, approval) {
    await api.post(`/advisor/registrations/${id}`, { approval });
    setMsg(t('common.saved'));
    pending.reload();
  }
  if (students.loading) return <Loading />;
  if (students.error) return <LoadError error={students.error} onRetry={students.reload} />;
  return (
    <div className="stack">
      <h2 className="m0">{t('portal.advisor')}</h2>
      {msg && <p className="muted">{msg}</p>}
      <section className="portal-card">
        <h3 className="m0">{t('portal.pendingReg')}</h3>
        {(pending.data || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
        {(pending.data || []).map((row) => (
          <div key={row.id} className="row between">
            <span>{row.student_code} · {row.code} {pick(row.name_ar, row.name_en)}</span>
            <span>
              <button type="button" className="b b-primary" onClick={() => decide(row.id, 'approved')}>{t('portal.approve')}</button>
              <button type="button" className="b b-ghost" onClick={() => decide(row.id, 'rejected')}>{t('portal.reject')}</button>
            </span>
          </div>
        ))}
      </section>
      <div className="portal-stats">
        {(students.data || []).map((student) => (
          <Link key={student.id} className="portal-card" to={`/advisor/students/${student.id}`}>
            <strong>{pick(student.full_name_ar, student.full_name_en)}</strong>
            <div className="muted"><bdi>{student.student_code}</bdi> · GPA {student.cgpa ?? '—'}</div>
            {student.highRisk > 0 && <Tag kind="err">{t('pred.high')} {student.highRisk}</Tag>}
          </Link>
        ))}
      </div>
    </div>
  );
}

export function AdvisorStudent() {
  const { id } = useParams();
  const { t, pick } = useLanguage();
  const detail = useFetch(`/advisor/students/${id}`);
  const [message, setMessage] = useState('');
  if (detail.loading) return <Loading />;
  if (detail.error || !detail.data) return <LoadError error={detail.error} onRetry={detail.reload} />;
  const { plan, prediction, warnings } = detail.data;
  async function warn(event) {
    event.preventDefault();
    await api.post(`/advisor/students/${id}/warnings`, { level: 'warning', message });
    setMessage('');
    detail.reload();
  }
  return (
    <div className="stack">
      <h2 className="m0">{pick(plan.student.full_name_ar, plan.student.full_name_en)}</h2>
      <p className="muted">GPA {detail.data.standing.cgpa ?? '—'} · {plan.progressPct}%</p>
      <section className="portal-card">
        <h3 className="m0">{t('portal.recommend')}</h3>
        {plan.recommendations.map((course) => <p key={course.id}>{course.code} {pick(course.name_ar, course.name_en)}</p>)}
      </section>
      <section className="portal-card">
        <h3 className="m0">{t('pred.atRisk')}</h3>
        {prediction.courses.filter((course) => course.risk !== 'low').map((course) => (
          <p key={course.offeringId}>{course.code} <Tag kind="warn">{t('pred.' + course.risk)}</Tag> {course.reasons.map((reason) => t('pred.reason.' + reason)).join(' · ')}</p>
        ))}
      </section>
      <section className="portal-card">
        <h3 className="m0">{t('portal.warnings')}</h3>
        {warnings.map((warning) => <p key={warning.id}><Tag>{warning.level}</Tag> {warning.message}</p>)}
        <form onSubmit={warn} className="row">
          <input value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t('portal.warning')} />
          <button className="b b-primary">{t('portal.issue')}</button>
        </form>
      </section>
    </div>
  );
}
