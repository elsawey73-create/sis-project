import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, homeByRole } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import AuthStage from '../components/shell/AuthStage';

export default function Login() {
  const { user, login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const from = useLocation().state?.from;
  const dest = from ? from.pathname + (from.search || '') : null;
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Already signed in.
  if (user) return <Navigate to={dest || homeByRole[user.role]} replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorCode('');
    setSubmitting(true);
    try {
      const u = await login(loginId, password);
      navigate(dest || homeByRole[u.role], { replace: true });
    } catch (err) {
      // Store the error code, not the sentence, so a language switch can retranslate it.
      setErrorCode(err.response?.data?.error || 'NETWORK');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthStage
      title={t('login.title')}
      onSubmit={handleSubmit}
      footer={<p><Link to="/forgot-password">{t('login.forgot')}</Link> · <Link to="/apply">{t('feat.apply')}</Link></p>}
    >
      <label>{t('login.id')}</label>
      <input
        type="text"
        dir="ltr"
        autoComplete="username"
        value={loginId}
        onChange={(e) => setLoginId(e.target.value)}
        required
      />
      <label>{t('login.password')}</label>
      <input
        type="password"
        dir="ltr"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      {errorCode && <div className="error">{t('error.' + errorCode)}</div>}
      <button className="btn" disabled={submitting}>
        {submitting ? t('login.submitting') : t('login.submit')}
      </button>
    </AuthStage>
  );
}
