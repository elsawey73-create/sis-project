import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading } from '../../components/ui';
import { Gauge, StatCard } from '../../components/ds';
import { isNativeApp } from '../../native/platform';
import { AdminHomeNative } from '../../native/views';
import { downloadFile } from '../../utils/download';
import { useFeedback } from '../../context/FeedbackContext';

export default function AdminHome() {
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
  const rate = data.enrollments && data.closed_sessions
    ? Math.round((marks / (Number(data.enrollments) * Number(data.closed_sessions))) * 1000) / 10
    : null;
  return (
    <>
      {isNativeApp() && <AdminHomeNative data={data} />}
      {!isNativeApp() && (
    <>
      <header className="acu-hero">
        <div>
          <h1>{t('nav.dashboard')}</h1>
          <p>{t('admin.currentSemester')}: {data.semester ? pick(data.semester.name_ar, data.semester.name_en) : '—'}</p>
        </div>
        <div className="acu-sem"><img src="/assets/acu-logo.png" alt="" /><span>{t('ui.adminPortal')}</span></div>
      </header>
      <div className="v3-split">
        <div className="stack">
          <div className="acu-stats">
            <StatCard label={t('role.student')} value={data.students} />
            <StatCard label={t('role.instructor')} value={data.instructors} />
            <StatCard label={t('role.advisor')} value={data.advisors ?? 0} />
            <StatCard label={t('stat.courses')} value={data.courses} />
            <StatCard label={t('portal.rooms')} value={data.rooms ?? 0} />
          </div>
          <section className="v3-panel">
            <h3>{t('portal.quick')}</h3>
            <div className="v3-actions">
              <Link className="b b-primary" to="/admin/users">{t('nav.users')}</Link>
              <Link className="b b-primary" to="/admin/catalog">{t('nav.manageCatalog')}</Link>
              <Link className="b b-primary" to="/admin/users">{t('portal.assign')}</Link>
              <Link className="b b-primary" to="/admin/offerings">{t('nav.offerings')}</Link>
              <Link className="b b-primary" to="/admin/rooms">{t('portal.rooms')}</Link>
            </div>
          </section>
          <section className="v3-panel">
            <h3>{t('portal.recent')}</h3>
            <div className="table-wrap">
              <table className="table table-cards">
                <thead><tr><th>{t('col.course')}</th><th>{t('role.instructor')}</th><th>{t('col.schedule')}</th><th>{t('portal.rooms')}</th></tr></thead>
                <tbody>
                  {(data.recent_classes || []).map((row) => (
                    <tr key={row.id}>
                      <td data-label={t('col.course')}><strong>{row.code}</strong> {pick(row.name_ar, row.name_en)}</td>
                      <td data-label={t('role.instructor')}>{pick(row.full_name_ar, row.full_name_en) || '—'}</td>
                      <td data-label={t('col.schedule')}>{row.day_of_week || '—'} {row.start_time ? String(row.start_time).slice(0, 5) : ''}</td>
                      <td data-label={t('portal.rooms')}>{row.room || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        <aside className="stack">
          <section className="v3-panel">
            <h3>{t('ui.system')}</h3>
            <Gauge value={rate} caption={rate == null ? '—' : `${rate}%`} sub={t('ui.overall')} />
            <p className="muted">{t('admin.openSessions')}: {data.open_sessions ?? 0}</p>
            <p className="muted">{t('admin.averageGrade')}: {data.average_grade ?? '—'}</p>
            <p className="muted">{t('stat.enrollments')}: {data.enrollments}</p>
          </section>
        </aside>
      </div>
      </>
      )}
      <div className="card gap-top">
        <h3 className="m0">{t('admin.settings')}</h3>
        <form className="row" onSubmit={async (e) => {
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
          <button className="b b-primary" type="submit">{t('common.save')}</button>
        </form>
        <p className="muted small">{t('admin.backupHint')}</p>
        <button type="button" className="b b-ghost" onClick={() => downloadFile('/admin/backup', 'unidex-backup.json')}>{t('admin.backup')}</button>
      </div>
      <div className="card gap-top">
        <h3 className="m0">{t('admin.activity')}</h3>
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
      </div>
      <div className="card gap-top">
        <h3 className="m0">{t('home.quickLinks')}</h3>
        <div className="toolbar">
          <Link className="b b-primary" to="/admin/users">{t('nav.users')}</Link>
          <Link className="b b-ghost" to="/admin/catalog">{t('nav.manageCatalog')}</Link>
          <Link className="b b-ghost" to="/admin/offerings">{t('nav.offerings')}</Link>
          <Link className="b b-ghost" to="/catalog">{t('nav.catalog')}</Link>
        </div>
      </div>
    </>
  );
}
