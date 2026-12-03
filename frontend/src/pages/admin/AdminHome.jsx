import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading } from '../../components/ui';
import { isNativeApp } from '../../native/platform';
import { AdminHomeNative } from '../../native/views';
import { downloadFile } from '../../utils/download';
import { useFeedback } from '../../context/FeedbackContext';
import Glyph, { IconCircle } from '../../components/shell/Icons';
import { givenName } from '../../utils/format';

export default function AdminHome() {
  const { user } = useAuth();
  const { t, pick } = useLanguage();
  const { data, error, loading, reload } = useFetch('/admin/stats');
  const activity = useFetch('/admin/activity');
  const settings = useFetch('/admin/settings');
  const { toast } = useFeedback();
  const [form, setForm] = useState(null);
  if (loading) return <Loading />;
  if (error || data == null) return <LoadError error={error} onRetry={reload} />;
  const values = form || {
    attendance_radius_m: settings.data?.attendance_radius_m ?? '',
    attendance_accuracy_cap_m: settings.data?.attendance_accuracy_cap_m ?? '',
    attendance_indoor_default: settings.data?.attendance_indoor_default ?? 0,
    attendance_ble_rssi_min: settings.data?.attendance_ble_rssi_min ?? '',
    absence_limit_pct: settings.data?.absence_limit_pct ?? '',
  };
  const marks = Number(data.attendance_marks) || 0;
  const possible = Number(data.attendance_possible) || 0;
  const rate = possible
    ? Math.round((marks / possible) * 1000) / 10
    : data.enrollments && data.closed_sessions
      ? Math.round((marks / (Number(data.enrollments) * Number(data.closed_sessions))) * 1000) / 10
      : null;
  const name = pick(user?.full_name_ar, user?.full_name_en);
  const first = givenName(name);
  const semester = data.semester ? pick(data.semester.name_ar, data.semester.name_en) : '';
  const pct = rate == null ? 0 : Math.max(0, Math.min(100, rate));

  return (
    <>
      {isNativeApp() && <AdminHomeNative data={data} />}
      {!isNativeApp() && (
        <>
          <header className="hero">
            <div>
              <h1>{t('home.hello').replace('{name}', first)}</h1>
              <p className="hero-meta">{t('ui.adminPortal')}{semester ? ` · ${semester}` : ''}</p>
            </div>
            {semester && <div className="sem-badge"><img src="/assets/acu-crest.png" alt="" /><span>{semester}</span></div>}
          </header>
          <section className="stats">
            <article className="stat-card"><IconCircle name="user" /><div><div className="stat-label">{t('role.student')}</div><div className="stat-value">{data.students}</div></div></article>
            <article className="stat-card"><IconCircle name="book" /><div><div className="stat-label">{t('role.instructor')}</div><div className="stat-value">{data.instructors}</div></div></article>
            <article className="stat-card"><IconCircle name="cap" /><div><div className="stat-label">{t('role.advisor')}</div><div className="stat-value">{data.advisors ?? 0}</div></div></article>
            <article className="stat-card"><IconCircle name="doc" /><div><div className="stat-label">{t('stat.courses')}</div><div className="stat-value">{data.courses}</div><div className="stat-hint">{t('portal.rooms')}: {data.rooms ?? 0}</div></div></article>
          </section>
          <div className="dash">
            <section className="panel">
              <div className="panel-head">
                <h2><Glyph name="calendar" /> {t('portal.recent')}</h2>
                <Link className="gold-link" to="/admin/offerings">{t('ui.viewAll')}</Link>
              </div>
              <div className="table-wrap">
                <table className="table table-cards">
                  <thead><tr><th>{t('col.course')}</th><th>{t('role.instructor')}</th><th>{t('col.schedule')}</th><th>{t('portal.rooms')}</th></tr></thead>
                  <tbody>
                    {(data.recent_classes || []).map((row) => (
                      <tr key={row.id}>
                        <td data-label={t('col.course')}><span className="course-code">{row.code}</span> {pick(row.name_ar, row.name_en)}</td>
                        <td data-label={t('role.instructor')}>{pick(row.full_name_ar, row.full_name_en) || '—'}</td>
                        <td data-label={t('col.schedule')}>{row.day_of_week || '—'} {row.start_time ? String(row.start_time).slice(0, 5) : ''}</td>
                        <td data-label={t('portal.rooms')}>{row.room || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel">
              <div className="panel-head"><h2><Glyph name="info" /> {t('ui.system')}</h2></div>
              <p className="m0">{t('ui.overall')}</p>
              <div className="progress-line">
                <div className="bar"><span style={{ width: `${pct}%` }} /></div>
                <strong>{rate == null ? '—' : `${rate}%`}</strong>
              </div>
              <p className="muted">{t('admin.openSessions')}: {data.open_sessions ?? 0}</p>
              <p className="muted">{t('admin.averageGrade')}: {data.average_grade ?? '—'}</p>
              <p className="muted">{t('stat.enrollments')}: {data.enrollments}</p>
              <div className="stack gap-top">
                <Link className="gold-link" to="/admin/users">{t('nav.users')}</Link>
                <Link className="gold-link" to="/admin/catalog">{t('nav.manageCatalog')}</Link>
                <Link className="gold-link" to="/admin/rooms">{t('portal.rooms')}</Link>
              </div>
            </section>
          </div>
        </>
      )}
      <section className="panel gap-top">
        <h2>{t('admin.settings')}</h2>
        <form className="form-grid" onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api.put('/admin/settings', values);
            toast({ type: 'success', message: t('common.saved') });
            settings.reload();
          } catch {
            toast({ type: 'error', message: t('error.SERVER_ERROR') });
          }
        }}>
          <label className="field"><span>{t('admin.radius')}</span><input value={values.attendance_radius_m} onChange={(e) => setForm({ ...values, attendance_radius_m: e.target.value })} /></label>
          <label className="field"><span>{t('admin.accuracy')}</span><input value={values.attendance_accuracy_cap_m} onChange={(e) => setForm({ ...values, attendance_accuracy_cap_m: e.target.value })} /></label>
          <label className="field"><span>{t('admin.absenceLimit')}</span><input value={values.absence_limit_pct} onChange={(e) => setForm({ ...values, absence_limit_pct: e.target.value })} /></label>
          <label className="field"><span>{t('admin.indoor')}</span><input type="checkbox" checked={Number(values.attendance_indoor_default) === 1} onChange={(e) => setForm({ ...values, attendance_indoor_default: e.target.checked ? 1 : 0 })} /></label>
          <label className="field"><span>{t('admin.bleRssi')}</span><input value={values.attendance_ble_rssi_min} onChange={(e) => setForm({ ...values, attendance_ble_rssi_min: e.target.value })} /></label>
          <div className="span-2"><button className="b b-primary" type="submit">{t('common.save')}</button></div>
        </form>
        <p className="muted small">{t('admin.backupHint')}</p>
        <button type="button" className="b b-ghost" onClick={() => downloadFile('/admin/backup', 'acu-backup.json')}>{t('admin.backup')}</button>
      </section>
      <section className="panel gap-top">
        <h2>{t('admin.activity')}</h2>
        <div className="table-wrap">
          <table className="table table-cards">
            <tbody>
              {(activity.data || []).slice(0, 12).map((row) => (
                <tr key={row.id}>
                  <td data-label={t('col.name')}>{pick(row.full_name_ar, row.full_name_en) || row.login_id || '—'}</td>
                  <td data-label={t('admin.activity')}>{row.action}</td>
                  <td data-label={t('att.date')}>{String(row.created_at).replace('T', ' ').slice(0, 16)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
