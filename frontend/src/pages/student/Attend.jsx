import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { Alert, EmptyState, Loading } from '../../components/ui';
import FaceCapture from '../../components/FaceCapture';
import { isNativeApp, openScanner } from '../../native/platform';
import { submitAttendance } from '../../utils/attendanceScan';
import { errorText } from '../../utils/format';

// Page opened by the QR code: /attend?s=<session>&t=<token>
export default function Attend() {
  const { t, pick } = useLanguage();
  const [params] = useSearchParams();
  const sessionId = params.get('s');
  const token = params.get('t');
  const [state, setState] = useState({ status: sessionId && token ? 'capture' : 'none' });

  async function onCapture(photo) {
    setState({ status: 'loading' });
    try {
      const response = await submitAttendance({ sessionId, token, photo });
      setState({ status: 'ok', data: response.data });
    } catch (error) {
      if (error.response?.data?.error === 'ALREADY_RECORDED') setState({ status: 'already' });
      else setState({ status: 'error', text: errorText(error, t) });
    }
  }

  return (
    <div className={isNativeApp() ? 'native-stack' : 'card center-card'}>
      {!isNativeApp() && <h2 className="m0">{t('nav.attendance')}</h2>}
      <div className="scan-steps" aria-hidden="true">
        <span className={`scan-step${state.status === 'none' || state.status === 'capture' ? ' is-on' : ''}`}>{t('att.stepPhoto')}</span>
        <span className={`scan-step${state.status === 'loading' ? ' is-on' : ''}`}>{t('att.stepPlace')}</span>
        <span className={`scan-step${state.status === 'ok' || state.status === 'already' ? ' is-on' : ''}`}>{t('att.stepDone')}</span>
      </div>
      {state.status === 'none' && <EmptyState title={isNativeApp() ? t('att.howtoApp') : t('att.howto')} />}
      {state.status === 'capture' && (
        <>
          <p className="muted">{t('att.faceHint')}</p>
          <FaceCapture onCapture={onCapture} />
        </>
      )}
      {state.status === 'loading' && (
        <>
          <p className="muted center-text">{t('att.saving')}</p>
          <Loading />
        </>
      )}
      {isNativeApp() && state.status !== 'loading' && state.status !== 'capture' && (
        <button type="button" className="b b-primary" onClick={openScanner}>{t('nav.scan')}</button>
      )}
      {state.status === 'error' && <Alert type="error">{state.text}</Alert>}
      {state.status === 'already' && <Alert type="success">{t('att.already')}</Alert>}
      {state.status === 'ok' && (
        <Alert type={state.data.status === 'late' ? 'warn' : 'success'}>
          ✅ {state.data.status === 'late' ? t('att.late') : t('att.recorded')} — <strong>{state.data.course.code}</strong> {pick(state.data.course.name_ar, state.data.course.name_en)}
        </Alert>
      )}
      <p><Link to="/student/attendance">{t('att.mine')}</Link></p>
    </div>
  );
}
