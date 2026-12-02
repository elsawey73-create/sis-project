import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import useFetch from '../hooks/useFetch';
import { GRADUATION_HOURS, formatHours } from '../utils/academic';
import { LoadError, Loading } from './ui';
import { Avatar, Gauge, Meter, RiskChip, StatCard } from './ds';

function hhmm(value) {
  return String(value || '').slice(0, 5);
}

export default function StudentOverview({ name, studentCode, department, summary, dashboard }) {
  const { t, pick } = useLanguage();
  const predictions = useFetch('/predictions/me');
  const exams = useFetch('/student/exams');
  const sum = summary.data;
  const board = dashboard?.data;
  if (summary.loading) return <Loading />;
  if (summary.error || !sum) return <LoadError error={summary.error} onRetry={summary.reload} />;
  const earned = formatHours(sum.standing?.credits_earned);
  const courses = predictions.data?.courses || [];
  return (
    <div className="v3-split">
      <div className="stack">
        <p className="muted m0">{studentCode ? <bdi>{studentCode}</bdi> : null} {department ? ` · ${department}` : ''}</p>
        <div className="v3-kpis">
          <StatCard label={t('stat.cgpa')} value={sum.standing?.cgpa ?? '—'} />
          <StatCard label={t('stat.creditsEarned')} value={`${earned} / ${GRADUATION_HOURS}`} hint={board ? `${t('portal.remainingHours')} ${board.creditsRemaining}` : null} />
          <article className="v3-stat">
            <Gauge value={board?.attendancePct} caption={board?.attendancePct == null ? '—' : `${board.attendancePct}%`} sub={t('home.attendance')} />
          </article>
          <article className="v3-stat">
            <div className="v3-stat-label">{t('portal.passed')} / {t('portal.failed')}</div>
            <div className="v3-stat-value">{board?.passed ?? '—'} <span className="muted">/ {board?.failed ?? '—'}</span></div>
            <div className="v3-stat-hint">{t('portal.registered')}: {board?.registered ?? '—'}</div>
          </article>
        </div>
        <section className="v3-panel">
          <div className="v3-row-between">
            <h3>{t('ui.todayLectures')}</h3>
            <Link to="/student/schedule">{t('ui.viewAll')}</Link>
          </div>
          {(board?.timetable || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
          {(board?.timetable || []).map((item, index) => (
            <div key={`${item.code}-${index}`} className="v3-row-between">
              <span>{hhmm(item.start_time)} · <strong>{item.code}</strong> {pick(item.name_ar, item.name_en)}</span>
              <span>
                <span className="v3-pill">{item.room || '—'}</span>
                {item.building ? <span className="v3-pill">{item.building}</span> : null}
              </span>
            </div>
          ))}
        </section>
        <section className="v3-panel">
          <h3>{t('ui.myCourses')}</h3>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead>
                <tr>
                  <th>{t('col.course')}</th>
                  <th>{t('home.attendance')}</th>
                  <th>{t('ui.predicted')}</th>
                  <th>{t('ui.risk')}</th>
                </tr>
              </thead>
              <tbody>
                {courses.length === 0 && <tr><td colSpan={4} className="muted">{t('pred.none')}</td></tr>}
                {courses.map((course) => {
                  const pct = course.attendance?.totalSessions
                    ? Math.round((course.attendance.attended / course.attendance.totalSessions) * 100)
                    : null;
                  return (
                    <tr key={course.offeringId}>
                      <td data-label={t('col.course')}>
                        <div className="v3-person">
                          <Avatar name={pick(course.name_ar, course.name_en)} />
                          <div><strong>{course.code}</strong><small>{pick(course.name_ar, course.name_en)}</small></div>
                        </div>
                      </td>
                      <td data-label={t('home.attendance')}>{pct == null ? '—' : <>{pct}% <Meter value={pct} /></>}</td>
                      <td data-label={t('ui.predicted')}>{course.letter || '—'}</td>
                      <td data-label={t('ui.risk')}><RiskChip risk={course.risk}>{t('pred.' + course.risk)}</RiskChip></td>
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
          <h3>{t('portal.notices')}</h3>
          {(board?.notices || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
          {(board?.notices || []).map((item) => (
            <p key={item.id}><strong>{item.code}</strong> {item.title}</p>
          ))}
          {(board?.pendingAssignments || []).map((item) => (
            <p key={item.id} className="muted">{item.code} · {item.title}</p>
          ))}
        </section>
        <section className="v3-panel">
          <h3>{t('ui.upcomingExams')}</h3>
          {(exams.data || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
          {(exams.data || []).slice(0, 4).map((exam) => (
            <p key={exam.id}><strong>{exam.code}</strong> {exam.title}<br /><span className="muted">{String(exam.exam_at).replace('T', ' ').slice(0, 16)}</span></p>
          ))}
        </section>
      </aside>
    </div>
  );
}
