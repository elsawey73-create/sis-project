import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { Alert, LoadError, Loading, Tag } from '../../components/ui';
import { useFeedback } from '../../context/FeedbackContext';
import { isNativeApp } from '../../native/platform';
import { DoctorHomeNative } from '../../native/views';
import { errorText, givenName, hhmm } from '../../utils/format';
import BleStatus from '../../native/BleStatus';
import { startLecture } from '../../utils/lecture';
import Glyph, { IconCircle } from '../../components/shell/Icons';

const DAY_ORDER = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function DoctorHome() {
  const { user } = useAuth();
  const { t, pick, lang } = useLanguage();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useFetch('/instructor/offerings');
  const [actionError, setActionError] = useState('');
  const [starting, setStarting] = useState(false);
  const [autoClose, setAutoClose] = useState('');
  const [indoorChoice, setIndoorChoice] = useState(null);
  const [liveAccuracy, setLiveAccuracy] = useState(null);
  const { toast } = useFeedback();
  const stats = useFetch('/instructor/stats');
  const limits = useFetch('/attendance/settings');
  const semesters = useFetch('/semesters');
  const indoorOn = indoorChoice == null ? !!limits.data?.indoorDefault : indoorChoice;

  async function startAttendance(o) {
    setStarting(true);
    setLiveAccuracy(null);
    try {
      const minutes = Number(autoClose);
      const sessionId = await startLecture({
        classId: o.id,
        resume: !!o.open_session_id,
        indoorMode: indoorOn,
        autoCloseMinutes: Number.isFinite(minutes) && minutes >= 5 ? minutes : undefined,
        onSample: (place) => setLiveAccuracy(place.accuracy),
      });
      navigate(`/doctor/attendance/${sessionId}`);
    } catch (e) {
      const text = errorText(e, t);
      setActionError(text);
      toast({ type: 'error', message: text });
    } finally {
      setStarting(false);
    }
  }

  if (loading) return <Loading />;
  if (error || data == null) return <LoadError error={error} onRetry={reload} />;
  const items = data.flatMap((o) => o.meetings.map((m) => ({
    ...m, code: o.code, section: o.section, name_ar: o.name_ar, name_en: o.name_en,
  }))).sort((a, b) => DAY_ORDER.indexOf(a.day_of_week) - DAY_ORDER.indexOf(b.day_of_week) || String(a.start_time).localeCompare(String(b.start_time)));
  const open = data.filter((o) => o.open_session_id);
  const pending = data.filter((o) => Number(o.pending_grades) > 0);
  const pendingTotal = data.reduce((n, o) => n + Number(o.pending_grades || 0), 0);
  const students = data.reduce((n, o) => n + Number(o.enrolled_count || 0), 0);
  const name = pick(user.full_name_ar, user.full_name_en);
  const first = givenName(name);
  const dept = user.instructor ? pick(user.instructor.department_ar, user.instructor.department_en) : '';
  const current = (semesters.data || []).find((row) => row.is_current);
  const semester = current ? pick(current.name_ar, current.name_en) : '';
  const dayLabel = (day) => (lang === 'en' ? t('day.long.' + day) : t('day.' + day));

  const controls = (
    <div className="stack">
      <label className="field">
        <span>{t('att.autoClose')}</span>
        <select value={autoClose} onChange={(e) => setAutoClose(e.target.value)}>
          <option value="">{t('att.autoCloseOff')}</option>
          <option value="10">10</option>
          <option value="20">20</option>
          <option value="40">40</option>
        </select>
      </label>
      <label className="field">
        <span>{t('att.indoor')}</span>
        <input type="checkbox" checked={indoorOn} onChange={(e) => setIndoorChoice(e.target.checked)} />
        <span className="muted small">{t('att.indoorHint')}</span>
        {starting && <span className="muted small">{t('att.locating')}{liveAccuracy == null ? '' : ` ${liveAccuracy} m`}</span>}
      </label>
      <BleStatus />
    </div>
  );

  if (isNativeApp()) {
    return (
      <>
        {controls}
        <DoctorHomeNative
          user={user}
          data={data}
          items={items}
          open={open}
          pending={pending}
          pendingTotal={pendingTotal}
          actionError={actionError}
          onStart={startAttendance}
        />
      </>
    );
  }

  return (
    <>
      <header className="hero">
        <div>
          <h1>{t('home.hello').replace('{name}', first)}</h1>
          <p className="hero-meta">
            {t('role.instructor')}{user.login_id ? <> · <bdi>{user.login_id}</bdi></> : null}
            {dept ? ` · ${dept}` : ''}
          </p>
        </div>
        {semester && (
          <div className="sem-badge">
            <img src="/assets/acu-crest.png" alt="" />
            <span>{semester}</span>
          </div>
        )}
      </header>
      <Alert>{actionError}</Alert>
      <section className="stats">
        <article className="stat-card"><IconCircle name="book" /><div><div className="stat-label">{t('home.sections')}</div><div className="stat-value">{data.length}</div><div className="stat-hint">{t('ui.instructorPortal')}</div></div></article>
        <article className="stat-card"><IconCircle name="doc" /><div><div className="stat-label">{t('home.pendingGrades')}</div><div className="stat-value">{pendingTotal}</div><div className="stat-hint">{pendingTotal > 0 ? t('col.pending') : t('home.nonePending')}</div></div></article>
        <article className="stat-card"><IconCircle name="check" /><div><div className="stat-label">{t('home.openSessions')}</div><div className="stat-value">{open.length}</div><div className="stat-hint">{t('att.live')}</div></div></article>
        <article className="stat-card"><IconCircle name="user" /><div><div className="stat-label">{t('col.students')}</div><div className="stat-value">{students}</div><div className="stat-hint">{t('dash.enrolledTerm')}</div></div></article>
      </section>
      <div className="dash">
        <section className="panel">
          <div className="panel-head">
            <h2><Glyph name="book" /> {t('nav.myCourses')}</h2>
          </div>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead>
                <tr>
                  <th>{t('col.course')}</th>
                  <th>{t('col.students')}</th>
                  <th>{t('col.schedule')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.length === 0 && <tr><td colSpan={4} className="muted">{t('reg.none')}</td></tr>}
                {data.map((o) => (
                  <tr key={o.id}>
                    <td data-label={t('col.course')}><span className="course-code">{o.code}</span> — {pick(o.name_ar, o.name_en)} {o.open_session_id ? <Tag kind="ok">{t('att.live')}</Tag> : null}</td>
                    <td data-label={t('col.students')}>{o.enrolled_count}/{o.capacity}</td>
                    <td data-label={t('col.schedule')}>{o.meetings.map((m) => `${t('day.' + m.day_of_week)} ${hhmm(m.start_time)}`).join(' · ')}</td>
                    <td data-label="" className="actions">
                      <Link className="b b-ghost" to={`/doctor/offerings/${o.id}`}>{t('doc.gradesStudents')}</Link>
                      <button type="button" className="b b-primary" disabled={starting} onClick={() => startAttendance(o)}>
                        {o.open_session_id ? t('doc.continueAtt') : t('att.startLecture')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <div className="stack">
          <section className="panel">
            <div className="panel-head"><h2><Glyph name="check" /> {t('att.startLecture')}</h2></div>
            <p className="muted">{t('att.startLectureHint')}</p>
            {controls}
          </section>
          <section className="panel">
            <div className="panel-head"><h2><Glyph name="mega" /> {t('home.openSessions')}</h2></div>
            {open.length === 0 && <p className="muted">{t('home.noneOpen')}</p>}
            {open.map((o) => (
              <article key={o.id} className="notice">
                <IconCircle name="check" />
                <div>
                  <strong>{o.code}</strong>
                  <span>{pick(o.name_ar, o.name_en)}</span>
                </div>
              </article>
            ))}
            {pending.length > 0 && <h3 className="gap-top">{t('home.pendingGrades')}</h3>}
            {pending.map((o) => (
              <p key={o.id}><Link to={`/doctor/offerings/${o.id}`}>{o.code}</Link> · {o.pending_grades}</p>
            ))}
          </section>
          {stats.data?.courses?.length > 0 && (
            <section className="panel">
              <div className="panel-head"><h2>{t('att.courseStats')}</h2></div>
              {stats.data.courses.map((course) => (
                <div key={course.id} className="bar-row">
                  <span>{course.code}</span>
                  <div className="bar-track"><span style={{ width: `${course.attendance_pct || 0}%` }} /></div>
                  <strong>{course.attendance_pct == null ? '—' : `${course.attendance_pct}%`}</strong>
                </div>
              ))}
            </section>
          )}
        </div>
        <section className="panel span-all">
          <div className="panel-head">
            <h2><Glyph name="calendar" /> {t('dash.weekly')}</h2>
          </div>
          <div className="table-wrap">
            <table className="table table-cards">
              <thead>
                <tr><th>{t('col.course')}</th><th>{t('col.day')}</th><th>{t('col.time')}</th><th>{t('col.room')}</th></tr>
              </thead>
              <tbody>
                {items.length === 0 && <tr><td colSpan={4} className="muted">{t('reg.none')}</td></tr>}
                {items.map((item, index) => (
                  <tr key={`${item.code}-${index}`}>
                    <td data-label={t('col.course')}><span className="course-code">{item.code}</span> — {pick(item.name_ar, item.name_en)}</td>
                    <td data-label={t('col.day')}>{dayLabel(item.day_of_week)}</td>
                    <td className="nowrap" data-label={t('col.time')}><bdi dir="ltr">{hhmm(item.start_time)} – {hhmm(item.end_time)}</bdi></td>
                    <td data-label={t('col.room')}>{item.room || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
