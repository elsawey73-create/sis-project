import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { GRADUATION_HOURS, REGULAR_LOAD_HOURS, formatHours, graduationProgress } from '../utils/academic';
import { LoadError, Loading, Tag } from './ui';

function Metric({ native, label, value, phrase, span }) {
  const valueClass = phrase ? ' is-phrase' : '';
  if (native) {
    return (
      <article className={`native-metric native-card${span ? ' home-span' : ''}`}>
        <div className={`native-metric-value${valueClass}`}>{value}</div>
        <div className="native-metric-label">{label}</div>
      </article>
    );
  }
  return (
    <div className={`stat${span ? ' home-span' : ''}`}>
      <div className={`stat-value${valueClass}`}>{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function HoursValue({ current }) {
  const { t } = useLanguage();
  return (
    <span className="home-hours">
      <bdi>{current}</bdi>
      <span>{t('home.outOf')}</span>
      <bdi>{REGULAR_LOAD_HOURS}</bdi>
    </span>
  );
}

export default function StudentOverview({ native, name, studentCode, department, summary, dashboard }) {
  const { t, pick } = useLanguage();
  const sum = summary.data;
  const progress = sum ? graduationProgress(sum.standing?.credits_earned) : null;
  const registered = sum ? formatHours(sum.current?.credits) : null;
  const card = native ? 'native-card' : 'card';

  return (
    <div className={native ? 'native-stack' : 'home-stack'}>
      <section className={native ? 'native-hero native-card' : 'card home-identity'}>
        <p className={native ? 'native-kicker' : 'home-kicker'}>{t('home.welcome')}</p>
        <h2 className="m0">{name}</h2>
        <p className="muted">
          {t('student.code')}: <bdi>{studentCode || '—'}</bdi>
          {' · '}
          {t('student.department')}: {department || '—'}
        </p>
      </section>

      {summary.loading ? <Loading /> : summary.error || !sum ? (
        <LoadError error={summary.error} onRetry={summary.reload} />
      ) : (
        <>
          <div className={native ? 'native-metrics home-metrics' : 'home-stats'}>
            <Metric native={native} label={t('stat.cgpa')} value={sum.standing?.cgpa ?? '—'} />
            <Metric native={native} label={t('stat.creditsEarned')} value={formatHours(sum.standing?.credits_earned)} />
            <Metric
              native={native}
              span={native}
              phrase
              label={t('home.registeredHours')}
              value={<HoursValue current={registered} />}
            />
          </div>
          <section className={card}>
            <div className="home-progress-head">
              <h3 className="m0">{t('home.graduation')}</h3>
              <strong><bdi>{formatHours(progress.earned)}/{GRADUATION_HOURS}</bdi></strong>
            </div>
            <div
              className="home-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={GRADUATION_HOURS}
              aria-valuenow={Math.min(progress.earned, GRADUATION_HOURS)}
              aria-label={t('home.graduation')}
            >
              <span style={{ width: `${progress.percent}%` }} />
            </div>
          </section>
        </>
      )}

      {dashboard?.data && (
        <section className="portal-grid">
          <div className="stack">
            <div className="portal-stats">
              <article className="portal-card"><p className="portal-kicker">{t('portal.passed')}</p><div className="portal-value">{dashboard.data.passed}</div></article>
              <article className="portal-card"><p className="portal-kicker">{t('portal.failed')}</p><div className="portal-value">{dashboard.data.failed}</div></article>
              <article className="portal-card"><p className="portal-kicker">{t('portal.registered')}</p><div className="portal-value">{dashboard.data.registered}</div></article>
              <article className="portal-card"><p className="portal-kicker">{t('portal.remainingHours')}</p><div className="portal-value">{dashboard.data.creditsRemaining}</div></article>
            </div>
            <div className="portal-card">
              <h3 className="m0">{t('portal.today')}</h3>
              {dashboard.data.timetable.length === 0 && <p className="muted">{t('portal.none')}</p>}
              {dashboard.data.timetable.map((item, index) => (
                <article key={`${item.code}-${index}`} className="slot">
                  <strong>{item.code}</strong> {pick(item.name_ar, item.name_en)}
                  <div className="muted">{String(item.start_time).slice(0, 5)}–{String(item.end_time).slice(0, 5)} · {item.room}{item.building ? ` · ${item.building}` : ''}</div>
                </article>
              ))}
            </div>
            <div className="portal-card">
              <h3 className="m0">{t('portal.assignments')}</h3>
              {dashboard.data.pendingAssignments.length === 0 && <p className="muted">{t('portal.none')}</p>}
              {dashboard.data.pendingAssignments.map((item) => <p key={item.id}>{item.code} · {item.title}</p>)}
            </div>
          </div>
          <aside className="stack">
            <article className="portal-card">
              <p className="portal-kicker">{t('home.attendance')}</p>
              <div className="ring" style={{ '--p': dashboard.data.attendancePct || 0 }}><span>{dashboard.data.attendancePct ?? '—'}%</span></div>
            </article>
            <article className="portal-card">
              <h3 className="m0">{t('portal.notices')}</h3>
              {dashboard.data.notices.length === 0 && <p className="muted">{t('portal.none')}</p>}
              {dashboard.data.notices.map((item) => <p key={item.id}><Tag>{item.code}</Tag> {item.title}</p>)}
            </article>
          </aside>
        </section>
      )}

      <div className={native ? 'native-actions' : 'home-actions'}>
        <Link className="b b-primary" to="/student/predictions">{t('nav.predictions')}</Link>
        <Link className="b b-ghost" to="/student/plan">{t('portal.plan')}</Link>
        <Link className="b b-ghost" to="/student/gpa">{t('portal.gpa')}</Link>
        <Link className="b b-ghost" to="/student/profile">{t('profile.edit')}</Link>
        <Link className="b b-ghost" to="/student/password">{t('password.change')}</Link>
      </div>
    </div>
  );
}
