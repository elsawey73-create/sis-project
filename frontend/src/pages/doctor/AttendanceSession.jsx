import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../../api/axios';
import { useLanguage } from '../../context/LanguageContext';
import { Alert, LoadError, Loading, Stat, Tag } from '../../components/ui';
import { useFeedback } from '../../context/FeedbackContext';
import BleStatus, { BleCoverage } from '../../native/BleStatus';
import { advertiseSession, stopBeacon } from '../../native/beaconScan';
import { isNativeApp } from '../../native/platform';
import { errorText } from '../../utils/format';
import { downloadFile } from '../../utils/download';
import { bestPosition } from '../../utils/geo';

function formatRemaining(totalSeconds) {
  const s = Math.max(0, Number(totalSeconds) || 0);
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export default function AttendanceSession() {
  const { id } = useParams();
  const { t, pick } = useLanguage();
  const [info, setInfo] = useState(null);
  const [qr, setQr] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [loadError, setLoadError] = useState(null);
  const [tokenError, setTokenError] = useState(null);
  const [error, setError] = useState('');
  const { toast } = useFeedback();
  const [refreshing, setRefreshing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [liveAccuracy, setLiveAccuracy] = useState(null);
  const [photos, setPhotos] = useState({});
  const photosRef = useRef({});

  const loadInfo = useCallback(
    () => api.get(`/attendance/sessions/${id}`)
      .then((r) => { setInfo(r.data); setLoadError(null); })
      .catch((e) => setLoadError(e)),
    [id]
  );

  const applyQr = useCallback((data) => {
    const expiresIn = Math.max(0, Number(data.expires_in) || 0);
    const expired = !!data.expired || expiresIn <= 0 || !data.qr_token;
    const issuedAt = Date.now();
    setNow(issuedAt);
    setQr({
      token: expired ? null : data.qr_token,
      beaconToken: expired ? null : data.beacon_token,
      expired,
      expiresIn,
      deadline: issuedAt + expiresIn * 1000,
    });
    setTokenError(null);
  }, []);

  const loadQr = useCallback(() => {
    api.get(`/attendance/sessions/${id}/qr`)
      .then((r) => applyQr(r.data))
      .catch((e) => {
        if (e.response?.status !== 404) {
          setTokenError(e);
          return;
        }
        api.post(`/attendance/sessions/${id}/qr`)
          .then((r) => applyQr(r.data))
          .catch((createError) => setTokenError(createError));
      });
  }, [id, applyQr]);

  // Refresh the roster every 4 seconds.
  useEffect(() => {
    loadInfo();
    const i = setInterval(loadInfo, 4000);
    return () => clearInterval(i);
  }, [loadInfo]);

  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);

  const open = info?.session.status === 'open';

  useEffect(() => {
    if (!open || !qr?.beaconToken || !info?.session.id) return undefined;
    let alive = true;
    advertiseSession({ sessionId: info.session.id, token: qr.beaconToken }).then(() => {
      if (!alive) stopBeacon();
    });
    return () => { alive = false; stopBeacon(); };
  }, [open, qr?.beaconToken, info?.session.id]);

  useEffect(() => {
    if (!open) return undefined;
    loadQr();
    return undefined;
  }, [open, loadQr]);

  // Rotate the code every 60 seconds. Refresh slightly early so a new code is
  // on screen as the previous one is invalidated.
  const refreshDelay = qr?.deadline ? Math.max(0, qr.deadline - now - 1500) : null;
  useEffect(() => {
    if (!open || !qr?.token || refreshDelay == null) return undefined;
    const timer = window.setTimeout(() => { refreshQr(); }, Math.max(500, refreshDelay));
    return () => window.clearTimeout(timer);
  }, [open, qr?.token, refreshDelay]);

  useEffect(() => {
    if (!info) return undefined;
    let alive = true;
    info.students.filter((student) => student.has_photo && !photosRef.current[student.student_id]).forEach((student) => {
      api.get(`/attendance/sessions/${id}/students/${student.student_id}/photo`, { responseType: 'blob' })
        .then((response) => {
          if (!alive) return;
          const url = URL.createObjectURL(response.data);
          photosRef.current[student.student_id] = url;
          setPhotos((current) => ({ ...current, [student.student_id]: url }));
        })
        .catch(() => {});
    });
    return () => { alive = false; };
  }, [info, id]);

  useEffect(() => () => {
    Object.values(photosRef.current).forEach((url) => URL.revokeObjectURL(url));
  }, []);

  async function refreshQr() {
    setRefreshing(true);
    try {
      const r = await api.post(`/attendance/sessions/${id}/qr/refresh`);
      applyQr(r.data);
    } catch (e) {
      setTokenError(e);
    } finally {
      setRefreshing(false);
    }
  }

  async function refreshLocation() {
    setLocating(true);
    setLiveAccuracy(null);
    try {
      const place = await bestPosition({ onSample: (sample) => setLiveAccuracy(sample.accuracy) });
      await api.post(`/attendance/sessions/${id}/location`, {
        latitude: place.latitude,
        longitude: place.longitude,
        accuracy: place.accuracy,
      });
      toast({ type: 'success', message: `${t('att.doctorAccuracy')}: ${place.accuracy == null ? '—' : `${place.accuracy} m`}` });
      loadInfo();
    } catch (e) {
      const text = errorText(e, t);
      setError(text);
      toast({ type: 'error', message: text });
    } finally {
      setLocating(false);
    }
  }

  async function setIndoor(next) {
    try {
      await api.put(`/attendance/sessions/${id}/indoor`, { indoor_mode: next });
      loadInfo();
    } catch (e) {
      const text = errorText(e, t);
      setError(text);
      toast({ type: 'error', message: text });
    }
  }

  async function close() {
    try {
      await api.post(`/attendance/sessions/${id}/close`);
      stopBeacon();
      setQr(null);
      setTokenError(null);
      loadInfo();
    } catch (e) {
      const text = errorText(e, t);
      setError(text);
      toast({ type: 'error', message: text });
    }
  }
  async function mark(studentId, status) {
    try { await api.put(`/attendance/sessions/${id}/students/${studentId}`, { status }); loadInfo(); }
    catch (e) {
      const text = errorText(e, t);
      setError(text);
      toast({ type: 'error', message: text });
    }
  }

  if (!info) return loadError ? <LoadError error={loadError} onRetry={loadInfo} /> : <Loading />;
  const { session, students, present, total } = info;
  const native = isNativeApp();
  const remaining = qr && qr.token && !qr.expired
    ? Math.min(qr.expiresIn, Math.max(0, Math.floor((qr.deadline - now) / 1000)))
    : 0;
  const timedOut = !!(qr && !qr.expired && (now >= qr.deadline || remaining <= 0));
  const showCode = !!(qr && qr.token && !qr.expired && !timedOut);
  const url = showCode ? `${window.location.origin}/attend?s=${id}&t=${qr.token}` : '';
  const phoneCannotOpen = !native && ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

  return (
    <>
      <div className="card">
        <div className="row between">
          <h2 className="m0">{native ? `${session.code} ${pick(session.name_ar, session.name_en)}` : `${t('nav.attendance')} — ${session.code} ${pick(session.name_ar, session.name_en)}`}</h2>
          <span className="row">
            {Number(session.indoor_mode) === 1 && <Tag kind="info">{t('att.indoor')}</Tag>}
            <Link to={`/doctor/offerings/${session.offering_id}`}>← {t('doc.gradesStudents')}</Link>
          </span>
        </div>
        <p className="muted small">
          {t('att.doctorAccuracy')}: {session.accuracy_m == null ? t('att.noAccuracy') : `${session.accuracy_m} m`}
          {locating ? ` · ${t('att.locating')}${liveAccuracy == null ? '' : ` ${liveAccuracy} m`}` : ''}
        </p>
        {open && (
          <div className="row">
            <button type="button" className="b b-ghost" disabled={locating} onClick={refreshLocation}>{t('att.refreshLocation')}</button>
            <label className="field">
              <input type="checkbox" checked={Number(session.indoor_mode) === 1} onChange={(e) => setIndoor(e.target.checked)} />
              <span>{t('att.indoor')}</span>
            </label>
          </div>
        )}
        <p className="muted small">{t('att.indoorHint')}</p>
        <BleStatus />
        <BleCoverage students={students} />
        {loadError && <LoadError error={loadError} onRetry={loadInfo} />}
        <Alert>{error}</Alert>
      </div>

      <div className={native ? 'native-stack' : 'grid-qr gap-top'}>
        <div className={native ? 'native-card center-text' : 'card center-text'}>
          {open ? (
            <>
              {phoneCannotOpen && <Alert type="warn">{t('att.phoneHost')}</Alert>}
              {showCode ? (
                <div className="qr-box">
                  <QRCodeSVG value={url} size={280} includeMargin bgColor="#FFFFFF" fgColor="#0F172A" />
                </div>
              ) : (qr?.expired || timedOut) ? (
                <div className="qr-box qr-expired"><p className="m0">{t('att.qrExpired')}</p></div>
              ) : tokenError ? null : (
                <div className="qr-box"><Loading /></div>
              )}
              {showCode && (
                <>
                  <p className="muted small qr-timer-label">{t('att.qrRemaining')}</p>
                  <p className="qr-timer">{formatRemaining(remaining)}</p>
                  <div className="qr-meter" aria-hidden="true"><span style={{ width: `${Math.min(100, (remaining / (qr.expiresIn || 60)) * 100)}%` }} /></div>
                </>
              )}
              {tokenError && <LoadError error={tokenError} onRetry={showCode ? refreshQr : loadQr} />}
              <p className="muted small">{native ? t('att.qrHintApp') : t('att.qrHint')}</p>
              <div className="row qr-actions">
                <button className="b b-ghost" disabled={refreshing} onClick={refreshQr}>{t('att.refreshQr')}</button>
                <button className="b b-ghost" onClick={() => downloadFile(`/attendance/sessions/${id}/report?format=xlsx`, `attendance-${id}.xlsx`)}>{t('att.exportXlsx')}</button>
                <button className="b b-ghost" onClick={() => downloadFile(`/attendance/sessions/${id}/report?format=pdf`, `attendance-${id}.pdf`)}>{t('att.exportPdf')}</button>
                <button className="b b-danger" onClick={close}>{t('att.close')}</button>
              </div>
            </>
          ) : (
            <p className="muted">🔒 {t('att.closed')}</p>
          )}
        </div>
        <div className={native ? 'native-stack' : 'card'}>
          <Stat label={t('att.attended')} value={`${present} / ${total}`} />
          {students.length === 0 && <p className="muted">{t('reg.none')}</p>}
          <div className="roster-list">
            {students.map((s) => (
              <article key={s.student_id} className="roster-card">
                {photos[s.student_id]
                  ? <img className="face-thumb" src={photos[s.student_id]} alt="" />
                  : <span className="thread-avatar" aria-hidden="true">{(pick(s.full_name_ar, s.full_name_en) || '?').trim().charAt(0)}</span>}
                <div>
                  <strong>{pick(s.full_name_ar, s.full_name_en)}</strong>
                  <div className="muted small"><bdi>{s.student_code}</bdi></div>
                  {s.method === 'manual' && <div className="muted small">{t('att.manualBy')} {pick(s.marked_by_ar, s.marked_by_en)}</div>}
                  {s.distance_m != null && <div className="muted small">{t('att.distance')}: {s.distance_m} m{s.accuracy_m == null ? '' : ` · ${t('att.studentAccuracy')}: ${s.accuracy_m} m`}</div>}
                  {s.verify_method && <Tag kind={s.verify_method === 'ble' ? 'ok' : 'info'}>{t('att.verify.' + s.verify_method)}{s.beacon_rssi == null ? '' : ` ${s.beacon_rssi} dBm`}</Tag>}
                </div>
                <select className={`status-select status-${s.status || 'absent'}`} value={s.status || 'absent'} onChange={(e) => mark(s.student_id, e.target.value)} aria-label={t('att.attended')}>
                  {['present', 'late', 'excused', 'absent'].map((v) => <option key={v} value={v}>{t('att.s.' + v)}</option>)}
                </select>
              </article>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
