import { useLanguage } from '../context/LanguageContext';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeSwitcher from './ThemeSwitcher';

function Shield() {
  return (
    <span className="auth-shield" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <path d="M12 3 5 6v6c0 4.2 2.8 7.4 7 9 4.2-1.6 7-4.8 7-9V6l-7-3Z" stroke="white" strokeWidth="1.7" />
        <path d="M9 12.2 11 14l4-4" stroke="white" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export default function AuthFrame({ title, hint, onSubmit, children, footer }) {
  const { t } = useLanguage();
  return (
    <div className="auth-split">
      <aside className="auth-brand">
        <Shield />
        <p className="auth-kicker">Unidex</p>
        <h1>{t('auth.lead')}</h1>
        <p>{t('app.tagline')}</p>
      </aside>
      <main className="auth-main">
        <div className="auth-tools">
          <ThemeSwitcher />
          <LanguageSwitcher />
        </div>
        <form className="auth-card" onSubmit={onSubmit}>
          <h2>{title}</h2>
          {hint ? <p className="muted">{hint}</p> : null}
          {children}
        </form>
        {footer}
      </main>
    </div>
  );
}
