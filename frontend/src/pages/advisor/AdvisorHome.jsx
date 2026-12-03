import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axios';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading, Tag } from '../../components/ui';
import { Avatar, Meter, RiskChip, StatCard } from '../../components/ds';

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
  const rows = students.data || [];
  const waiting = pending.data || [];
  const atRisk = rows.filter((student) => student.highRisk > 0);
  return (
    <>
    <header className="acu-hero">
      <div>
        <h1>{t('ui.advisorPortal')}</h1>
        <p>{t('ui.assigned')}: {(students.data || []).length}</p>
      </div>
      <div className="acu-sem"><img src="/assets/acu-logo.png" alt="" /><span>ACU</span></div>
    </header>
    <div className="v3-split">
      <div className="stack">
        {msg && <p className="muted">{msg}</p>}
        <div className="acu-stats">
          <StatCard label={t('ui.assigned')} value={rows.length} />
          <StatCard label={t('portal.pendingReg')} value={waiting.length} />
          <StatCard label={t('pred.atRisk')} value={atRisk.length} />
          <StatCard label={t('ui.warningsIssued')} value={rows.reduce((sum, student) => sum + (student.warnings || 0), 0)} />
        </div>
        <section className="v3-panel">
          <h3>{t('ui.myStudents')}</h3>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead>
                <tr>
                  <th>{t('col.student')}</th>
                  <th>GPA</th>
                  <th>{t('stat.creditsEarned')}</th>
                  <th>{t('ui.risk')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((student) => {
                  const risk = student.highRisk > 0 ? 'high' : Number(student.cgpa) > 0 && Number(student.cgpa) < 2 ? 'medium' : 'low';
                  return (
                    <tr key={student.id}>
                      <td data-label={t('col.student')}>
                        <div className="v3-person">
                          <Avatar name={pick(student.full_name_ar, student.full_name_en)} />
                          <div>
                            <strong>{pick(student.full_name_ar, student.full_name_en)}</strong>
                            <small><bdi>{student.student_code}</bdi></small>
                          </div>
                        </div>
                      </td>
                      <td data-label="GPA">{student.cgpa ?? '—'} <Meter value={student.cgpa == null ? null : Number(student.cgpa) * 25} /></td>
                      <td data-label={t('stat.creditsEarned')}>{student.credits_earned ?? '—'}</td>
                      <td data-label={t('ui.risk')}><RiskChip risk={risk}>{t('pred.' + risk)}</RiskChip></td>
                      <td data-label=""><Link to={`/advisor/students/${student.id}`}>{t('ui.viewPlan')}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <aside className="stack">
        <section className="v3-panel">
          <h3>{t('ui.requests')}</h3>
          {waiting.length === 0 && <p className="muted">{t('portal.none')}</p>}
          {waiting.map((row) => (
            <div key={row.id} className="stack">
              <div className="v3-person">
                <Avatar name={pick(row.full_name_ar, row.full_name_en)} />
                <div>
                  <strong>{pick(row.full_name_ar, row.full_name_en)}</strong>
                  <small>{row.code} {pick(row.name_ar, row.name_en)}</small>
                </div>
              </div>
              <div className="v3-actions">
                <button type="button" className="b b-primary" onClick={() => decide(row.id, 'approved')}>{t('portal.approve')}</button>
                <button type="button" className="b b-ghost" onClick={() => decide(row.id, 'rejected')}>{t('portal.reject')}</button>
              </div>
            </div>
          ))}
        </section>
        <section className="v3-panel">
          <h3>{t('pred.atRisk')}</h3>
          {atRisk.length === 0 && <p className="muted">{t('pred.atRiskNone')}</p>}
          {atRisk.map((student) => (
            <Link key={student.id} className="v3-person" to={`/advisor/students/${student.id}`}>
              <Avatar name={pick(student.full_name_ar, student.full_name_en)} />
              <div>
                <strong>{pick(student.full_name_ar, student.full_name_en)}</strong>
                <small>GPA {student.cgpa ?? '—'} · {t('pred.high')} {student.highRisk}</small>
              </div>
              <RiskChip risk="high">{t('pred.high')}</RiskChip>
            </Link>
          ))}
        </section>
      </aside>
    </div>
    </>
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
