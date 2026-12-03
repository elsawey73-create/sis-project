import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading, Tag } from '../../components/ui';
import { RiskChip } from '../../components/ds';
import Glyph, { IconCircle } from '../../components/shell/Icons';
import { givenName } from '../../utils/format';

export default function AdvisorHome() {
  const { user } = useAuth();
  const { t, pick } = useLanguage();
  const students = useFetch('/advisor/students');
  const pending = useFetch('/advisor/registrations');
  const semesters = useFetch('/semesters');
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
  const warnings = rows.reduce((sum, student) => sum + (student.warnings || 0), 0);
  const name = pick(user?.full_name_ar, user?.full_name_en);
  const first = givenName(name);
  const current = (semesters.data || []).find((row) => row.is_current);
  const semester = current ? pick(current.name_ar, current.name_en) : '';
  return (
    <>
      <header className="hero">
        <div>
          <h1>{t('home.hello').replace('{name}', first)}</h1>
          <p className="hero-meta">{t('ui.advisorPortal')}{user?.login_id ? <> · <bdi>{user.login_id}</bdi></> : null}</p>
        </div>
        {semester && <div className="sem-badge"><img src="/assets/acu-crest.png" alt="" /><span>{semester}</span></div>}
      </header>
      {msg && <p className="alert alert-success">{msg}</p>}
      <section className="stats">
        <article className="stat-card"><IconCircle name="user" /><div><div className="stat-label">{t('ui.assigned')}</div><div className="stat-value">{rows.length}</div></div></article>
        <article className="stat-card"><IconCircle name="doc" /><div><div className="stat-label">{t('portal.pendingReg')}</div><div className="stat-value">{waiting.length}</div></div></article>
        <article className="stat-card"><IconCircle name="info" /><div><div className="stat-label">{t('pred.atRisk')}</div><div className="stat-value">{atRisk.length}</div></div></article>
        <article className="stat-card"><IconCircle name="mega" /><div><div className="stat-label">{t('ui.warningsIssued')}</div><div className="stat-value">{warnings}</div></div></article>
      </section>
      <div className="dash">
        <section className="panel">
          <div className="panel-head"><h2><Glyph name="user" /> {t('ui.myStudents')}</h2></div>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead>
                <tr>
                  <th>{t('col.student')}</th>
                  <th>GPA</th>
                  <th>{t('stat.credits')}</th>
                  <th>{t('ui.risk')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={5} className="muted">{t('portal.none')}</td></tr>}
                {rows.map((student) => {
                  const risk = student.highRisk > 0 ? 'high' : Number(student.cgpa) > 0 && Number(student.cgpa) < 2 ? 'medium' : 'low';
                  return (
                    <tr key={student.id}>
                      <td data-label={t('col.student')}>
                        <strong>{pick(student.full_name_ar, student.full_name_en)}</strong>
                        <div className="muted small"><bdi>{student.student_code}</bdi></div>
                      </td>
                      <td data-label="GPA">{student.cgpa ?? '—'}</td>
                      <td data-label={t('stat.credits')}>{student.credits_earned ?? '—'}</td>
                      <td data-label={t('ui.risk')}><RiskChip risk={risk}>{t('pred.' + risk)}</RiskChip></td>
                      <td data-label=""><Link className="gold-link" to={`/advisor/students/${student.id}`}>{t('ui.viewPlan')}</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2><Glyph name="doc" /> {t('ui.requests')}</h2></div>
            {waiting.length === 0 && <p className="muted">{t('portal.none')}</p>}
            {waiting.map((row) => (
              <article key={row.id} className="notice">
                <IconCircle name="user" />
                <div>
                  <strong>{pick(row.full_name_ar, row.full_name_en)}</strong>
                  <span>{row.code} {pick(row.name_ar, row.name_en)}</span>
                  <div className="row gap-top">
                    <button type="button" className="b b-primary" onClick={() => decide(row.id, 'approved')}>{t('portal.approve')}</button>
                    <button type="button" className="b b-ghost" onClick={() => decide(row.id, 'rejected')}>{t('portal.reject')}</button>
                  </div>
                </div>
              </article>
            ))}
          </section>
          <section className="panel">
            <div className="panel-head"><h2><Glyph name="info" /> {t('pred.atRisk')}</h2></div>
            {atRisk.length === 0 && <p className="muted">{t('pred.atRiskNone')}</p>}
            {atRisk.map((student) => (
              <Link key={student.id} className="notice" to={`/advisor/students/${student.id}`}>
                <IconCircle name="user" />
                <div>
                  <strong>{pick(student.full_name_ar, student.full_name_en)}</strong>
                  <span>GPA {student.cgpa ?? '—'} · {t('pred.high')} {student.highRisk}</span>
                </div>
              </Link>
            ))}
          </section>
        </div>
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
      <header className="hero">
        <div>
          <h1>{pick(plan.student.full_name_ar, plan.student.full_name_en)}</h1>
          <p className="hero-meta">GPA {detail.data.standing.cgpa ?? '—'} · {plan.progressPct}%</p>
        </div>
      </header>
      <section className="panel">
        <div className="panel-head"><h2>{t('portal.progress')}</h2></div>
        <div className="progress-line">
          <div className="bar"><span style={{ width: `${plan.progressPct || 0}%` }} /></div>
          <strong>{plan.progressPct}%</strong>
        </div>
      </section>
      <section className="panel">
        <h2>{t('portal.recommend')}</h2>
        {plan.recommendations.map((course) => <p key={course.id}>{course.code} {pick(course.name_ar, course.name_en)}</p>)}
        {plan.recommendations.length === 0 && <p className="muted">{t('portal.none')}</p>}
      </section>
      <section className="panel">
        <h2>{t('pred.atRisk')}</h2>
        {prediction.courses.filter((course) => course.risk !== 'low').map((course) => (
          <p key={course.offeringId}>{course.code} <Tag kind="warn">{t('pred.' + course.risk)}</Tag> {course.reasons.map((reason) => t('pred.reason.' + reason)).join(' · ')}</p>
        ))}
      </section>
      <section className="panel">
        <h2>{t('portal.warnings')}</h2>
        {warnings.map((warning) => <p key={warning.id}><Tag>{warning.level}</Tag> {warning.message}</p>)}
        <form onSubmit={warn} className="row">
          <input value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t('portal.warning')} />
          <button className="b b-primary">{t('portal.issue')}</button>
        </form>
      </section>
    </div>
  );
}
