import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { GRADUATION_HOURS } from '../../utils/academic';
import { LoadError, Loading } from '../../components/ui';

function hhmm(value) {
  return String(value || '').slice(0, 5);
}

export default function StudentHome() {
  const { user } = useAuth();
  const { t, pick } = useLanguage();
  const summary = useFetch('/student/summary');
  const board = useFetch('/student/dashboard');
  const schedule = useFetch('/enrollments/me?approved=1');
  const exams = useFetch('/student/exams');
  if (summary.loading) return <Loading />;
  if (summary.error || !summary.data) return <LoadError error={summary.error} onRetry={summary.reload} />;
  const standing = summary.data.standing || {};
  const earned = Number(standing.credits_earned) || 0;
  const pct = Math.min(100, Math.round((earned / GRADUATION_HOURS) * 100));
  const attendance = board.data?.attendancePct;
  const meetings = (schedule.data?.courses || []).flatMap((course) => (course.meetings || []).map((meeting) => ({
    ...meeting,
    code: course.code,
    name: pick(course.name_ar, course.name_en),
  })));
  const name = pick(user.full_name_ar, user.full_name_en);
  const student = user.student || {};
  return (
    <>
      <header className="acu-hero">
        <div>
          <h1>{t('home.welcome')}, {name}.</h1>
          <p>
            {t('student.code')}: <bdi>{student.student_code || '—'}</bdi>
            {' · '}
            {student.level ? `${t('student.level')} ${student.level}` : t('role.student')}
            {' · '}
            {pick(student.department_ar, student.department_en) || '—'}
          </p>
        </div>
        <div className="acu-sem">
          <img src="/assets/acu-logo.png" alt="" />
          <span>{summary.data.semester ? pick(summary.data.semester.name_ar, summary.data.semester.name_en) : '—'}</span>
        </div>
      </header>
      <section className="acu-stats">
        <article className="acu-stat"><span className="acu-ico">★</span><div><small>GPA</small><b>{standing.cgpa ?? '—'}</b><span>{t('stat.outOf')}</span></div></article>
        <article className="acu-stat"><span className="acu-ico">🎓</span><div><small>{t('stat.creditsEarned')}</small><b>{earned} / {GRADUATION_HOURS}</b><span>{pct}%</span></div></article>
        <article className="acu-stat"><span className="acu-ico">✓</span><div><small>{t('home.attendance')}</small><b>{attendance == null ? '—' : `${attendance}%`}</b><span>{t('home.overall')}</span></div></article>
        <article className="acu-stat"><span className="acu-ico">☰</span><div><small>{t('nav.courses')}</small><b>{summary.data.current?.courses ?? board.data?.registered ?? 0}</b><span>{t('home.enrolledNow')}</span></div></article>
      </section>
      <div className="acu-grid">
        <section className="acu-card">
          <div className="acu-card-head"><h2>{t('home.weekly')}</h2><Link className="acu-link" to="/student/schedule">{t('home.viewSchedule')} →</Link></div>
          <table className="acu-table">
            <thead><tr><th>{t('col.course')}</th><th>{t('col.day')}</th><th>{t('col.time')}</th><th>{t('portal.rooms')}</th></tr></thead>
            <tbody>
              {meetings.length === 0 && <tr><td colSpan={4} className="acu-muted">{t('portal.none')}</td></tr>}
              {meetings.map((item, index) => (
                <tr key={`${item.code}-${index}`}>
                  <td><strong>{item.code}</strong> — {item.name}</td>
                  <td>{t('day.' + item.day_of_week)}</td>
                  <td>{hhmm(item.start_time)} – {hhmm(item.end_time)}</td>
                  <td>{item.room}{item.building ? ` · ${item.building}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <div className="stack">
          <section className="acu-card">
            <h2>{t('home.graduation')}</h2>
            <p className="acu-muted">{earned} / {GRADUATION_HOURS}</p>
            <div className="acu-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
            <p>{pct}% · {t('portal.remainingHours')} {Math.max(0, GRADUATION_HOURS - earned)}</p>
          </section>
          <section className="acu-card">
            <div className="acu-card-head"><h2>{t('portal.notices')}</h2><Link className="acu-link" to="/notifications">{t('home.viewAll')} →</Link></div>
            {(board.data?.notices || []).length === 0 && <p className="acu-muted">{t('portal.none')}</p>}
            {(board.data?.notices || []).map((item) => (
              <div key={item.id} className="acu-note"><span className="acu-ico">i</span><div><strong>{item.title}</strong><div className="acu-muted">{item.code}</div></div></div>
            ))}
          </section>
        </div>
      </div>
      <section className="acu-card acu-exams">
        <div><h2>{t('portal.exams')}</h2></div>
        {(exams.data || []).slice(0, 3).map((exam) => (
          <article key={exam.id} className="acu-exam">
            <span className="acu-muted">{String(exam.exam_at).replace('T', ' ').slice(0, 16)}</span>
            <strong>{exam.code}</strong>
            <span>{exam.title}</span>
          </article>
        ))}
        <Link className="acu-link" to="/student/exams">{t('home.viewExams')} →</Link>
      </section>
    </>
  );
}
