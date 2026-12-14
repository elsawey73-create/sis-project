import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import useFetch from '../hooks/useFetch';
import { GRADUATION_HOURS, formatHours, graduationProgress, publicStanding } from '../utils/academic';
import { givenName } from '../utils/format';
import { LoadError, Loading } from './ui';
import Glyph, { IconCircle } from './shell/Icons';

const DAY_ORDER = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function clock(value, lang) {
  const [h, m] = String(value || '').slice(0, 5).split(':').map(Number);
  if (!Number.isFinite(h)) return '';
  const date = new Date();
  date.setHours(h, m || 0, 0, 0);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', { hour: 'numeric', minute: '2-digit' }).format(date);
}

function written(value, lang) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG' : 'en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date);
}

function dayName(day, t, lang) {
  return lang === 'en' ? t('day.long.' + day) : t('day.' + day);
}

export default function StudentOverview({ name, studentCode, department, level, summary, dashboard }) {
  const { t, pick, lang } = useLanguage();
  const exams = useFetch('/student/exams');
  const schedule = useFetch('/enrollments/me?approved=1');
  const sum = summary.data;
  const board = dashboard?.data;
  if (summary.loading) return <Loading />;
  if (summary.error || !sum) return <LoadError error={summary.error} onRetry={summary.reload} />;

  const stats = publicStanding({
    hidden: Boolean(sum.results_hidden || board?.results_hidden),
    cgpa: sum.standing?.cgpa,
    creditsEarned: board?.creditsEarned ?? sum.standing?.credits_earned,
  });
  const progress = graduationProgress(stats.hidden ? 0 : stats.earned, board?.creditsRequired || GRADUATION_HOURS);
  const percent = Math.round(progress.percent);
  const gpa = stats.hidden ? t('error.RESULTS_HIDDEN') : (stats.gpa ?? '—');
  const earned = stats.hidden ? '—' : formatHours(stats.earned);
  const attendance = board?.attendancePct;
  const courses = board?.registered ?? sum.current?.courses ?? 0;
  const first = givenName(name);
  const semester = sum.semester ? pick(sum.semester.name_ar, sum.semester.name_en) : '';
  const meetings = (schedule.data?.courses || []).flatMap((course) => (course.meetings || []).map((meeting) => ({
    ...meeting,
    code: course.code,
    name_ar: course.name_ar,
    name_en: course.name_en,
  }))).sort((a, b) => DAY_ORDER.indexOf(a.day_of_week) - DAY_ORDER.indexOf(b.day_of_week) || String(a.start_time).localeCompare(String(b.start_time)));

  const notices = [];
  if (sum.semester?.registration_open) {
    notices.push({ id: 'reg', title: t('home.regHint'), meta: semester });
  }
  (board?.notices || []).forEach((item) => {
    notices.push({
      id: `n-${item.id}`,
      title: item.title,
      meta: `${item.code} · ${t('dash.posted').replace('{date}', written(item.created_at, lang))}`,
      icon: 'info',
    });
  });
  (board?.pendingAssignments || []).forEach((item) => {
    notices.push({
      id: `a-${item.id}`,
      title: item.title,
      meta: `${item.code}${item.due_at ? ` · ${written(item.due_at, lang)}` : ''}`,
      icon: 'doc',
    });
  });
  const examRows = (exams.data || []).slice(0, 4);

  return (
    <>
      <header className="hero">
        <div>
          <h1>{t('home.hello').replace('{name}', first)}</h1>
          <p className="hero-meta">
            {t('hero.studentId')}: <bdi>{studentCode || '—'}</bdi>
            {' · '}{t('hero.level')} {level || '—'}
            {department ? ` · ${department}` : ''}
          </p>
        </div>
        {semester && (
          <div className="sem-badge">
            <img src="/assets/acu-crest.png" alt="" />
            <span>{semester}</span>
          </div>
        )}
      </header>

      <section className="stats" aria-label={t('nav.dashboard')}>
        <article className="stat-card">
          <IconCircle name="star" />
          <div>
            <div className="stat-label">{t('stat.gpa')}</div>
            <div className="stat-value">{gpa}</div>
            <div className="stat-hint">{stats.hidden ? '' : t('dash.outOf')}</div>
          </div>
        </article>
        <article className="stat-card">
          <IconCircle name="cap" />
          <div>
            <div className="stat-label">{t('stat.credits')}</div>
            <div className="stat-value"><bdi dir="ltr">{stats.hidden ? earned : `${earned} / ${progress.total}`}</bdi></div>
            <div className="stat-hint">{stats.hidden ? '' : t('dash.percentDone').replace('{n}', String(percent))}</div>
          </div>
        </article>
        <article className="stat-card">
          <IconCircle name="check" />
          <div>
            <div className="stat-label">{t('home.attendance')}</div>
            <div className="stat-value">{attendance == null ? '—' : `${attendance}%`}</div>
            <div className="stat-hint">{attendance == null ? t('dash.noSessions') : t('dash.overall')}</div>
          </div>
        </article>
        <article className="stat-card">
          <IconCircle name="book" />
          <div>
            <div className="stat-label">{t('stat.courses')}</div>
            <div className="stat-value">{courses}</div>
            <div className="stat-hint">{t('dash.enrolledTerm')}</div>
          </div>
        </article>
      </section>

      <div className="dash">
        <section className="panel">
          <div className="panel-head">
            <h2><Glyph name="calendar" /> {t('dash.weekly')}</h2>
            <Link className="gold-link" to="/student/schedule">{t('dash.fullSchedule')}</Link>
          </div>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead>
                <tr>
                  <th>{t('col.course')}</th>
                  <th>{t('col.day')}</th>
                  <th>{t('col.time')}</th>
                  <th>{t('col.room')}</th>
                </tr>
              </thead>
              <tbody>
                {meetings.length === 0 && <tr><td colSpan={4} className="muted">{t('reg.none')}</td></tr>}
                {meetings.map((item, index) => (
                  <tr key={`${item.code}-${item.day_of_week}-${index}`}>
                    <td data-label={t('col.course')}><span className="course-code">{item.code}</span> — {pick(item.name_ar, item.name_en)}</td>
                    <td data-label={t('col.day')}>{dayName(item.day_of_week, t, lang)}</td>
                    <td className="nowrap" data-label={t('col.time')}><bdi dir="ltr">{clock(item.start_time, lang)} – {clock(item.end_time, lang)}</bdi></td>
                    <td data-label={t('col.room')}>{item.room || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2><Glyph name="cap" /> {t('dash.progress')}</h2>
            </div>
            <p className="m0">{t('dash.creditsLine').replace('{earned}', earned).replace('{total}', String(progress.total))}</p>
            <div className="progress-line">
              <div className="bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${percent}%` }} />
              </div>
              <strong>{percent}%</strong>
            </div>
            <p className="progress-note"><Glyph name="book" /> {Number(gpa) >= 2 || gpa === '—' ? t('dash.onTrack') : t('dash.keepGoing')}</p>
          </section>
          <section className="panel">
            <div className="panel-head">
              <h2><Glyph name="mega" /> {t('dash.announcements')}</h2>
            </div>
            {notices.length === 0 && <p className="muted">{t('dash.noAnnouncements')}</p>}
            {notices.slice(0, 4).map((item) => (
              <article key={item.id} className="notice">
                <IconCircle name={item.icon || 'info'} />
                <div>
                  <strong>{item.title}</strong>
                  {item.meta && <span>{item.meta}</span>}
                </div>
              </article>
            ))}
            <Link className="gold-link" to="/notifications">{t('dash.viewAnnouncements')}</Link>
          </section>
        </div>

        <section className="panel span-all">
          <div className="panel-head">
            <h2><Glyph name="calendar" /> {t('dash.exams')}</h2>
            <Link className="gold-link" to="/student/exams">{t('dash.fullExams')}</Link>
          </div>
          {examRows.length === 0 && <p className="muted">{t('dash.noExams')}</p>}
          {examRows.length > 0 && (
            <div className="exam-strip">
              {examRows.map((exam) => (
                <article key={exam.id} className="exam-item">
                  <div className="when">{written(exam.exam_at, lang)}</div>
                  <strong>{exam.code} — {pick(exam.name_ar, exam.name_en)}</strong>
                  <div className="where">{exam.title} · <bdi dir="ltr">{clock(String(exam.exam_at).slice(11), lang) || String(exam.exam_at).replace('T', ' ').slice(11, 16)}</bdi></div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
