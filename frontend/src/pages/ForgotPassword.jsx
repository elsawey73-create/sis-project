import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/axios';
import AuthFrame from '../components/AuthFrame';
import { useLanguage } from '../context/LanguageContext';

export default function ForgotPassword() {
  const { t } = useLanguage();
  const [identifier, setIdentifier] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorCode('');
    setAccepted(false);
    setSubmitting(true);
    try {
      await api.post('/auth/forgot-password', { identifier });
      setAccepted(true);
    } catch (err) {
      setErrorCode(err.response?.data?.error || 'NETWORK');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame
      title={t('reset.requestTitle')}
      hint={t('reset.requestHint')}
      onSubmit={handleSubmit}
      footer={<p className="auth-footer"><Link to="/login">{t('reset.backToLogin')}</Link></p>}
    >
      <label htmlFor="reset-identifier">{t('reset.identifier')}</label>
      <input
        id="reset-identifier"
        type="text"
        dir="ltr"
        autoComplete="username"
        value={identifier}
        onChange={(e) => setIdentifier(e.target.value)}
        required
      />
      {errorCode && <div className="error">{t('error.' + errorCode)}</div>}
      {accepted && (
        <div className="alert alert-success" role="status">
          <p className="m0"><strong>{t('reset.checkEmail')}</strong></p>
          <p className="m0">{t('reset.checkEmailHint')}</p>
        </div>
      )}
      <button className="btn" disabled={submitting}>
        {submitting ? t('reset.submitting') : t('reset.submit')}
      </button>
    </AuthFrame>
  );
}
