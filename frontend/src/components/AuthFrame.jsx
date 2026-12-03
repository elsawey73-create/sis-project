import { useLanguage } from '../context/LanguageContext';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeSwitcher from './ThemeSwitcher';

export default function AuthFrame({ title, hint, onSubmit, children, footer }) {
  const { t, lang } = useLanguage();
  return (
    <div className="auth-split">
      <aside className="auth-brand">
        <img src="/assets/acu-logo.png" alt="" />
        <p className="acu-muted" style={{ color: '#C6A15B' }}>{lang === 'ar' ? t('app.nameAr') : 'AHRAM CANADIAN UNIVERSITY'}</p>
        <h1>{t('app.short')}</h1>
        <p>{t('app.tagline')}</p>
      </aside>
      <main className="auth-main">
        <div className="auth-tools"><ThemeSwitcher /><LanguageSwitcher /></div>
        <form className="auth-card" onSubmit={onSubmit}>
          <h2>{title}</h2>
          {hint ? <p className="acu-muted">{hint}</p> : null}
          {children}
        </form>
        {footer}
      </main>
    </div>
  );
}
