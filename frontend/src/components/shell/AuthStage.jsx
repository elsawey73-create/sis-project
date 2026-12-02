import { useLanguage } from '../../context/LanguageContext';
import LanguageSwitcher from '../LanguageSwitcher';

export default function AuthStage({ title, hint, onSubmit, children, footer }) {
  const { t } = useLanguage();
  return (
    <div className="gate">
      <aside className="gate-brand">
        <img src="/assets/acu-crest.png" alt="" />
        <p className="acu-wordmark">{t('app.wordmark')}</p>
        <p>{t('auth.lead')}</p>
      </aside>
      <main className="gate-main">
        <div className="gate-tools">
          <LanguageSwitcher />
        </div>
        <form className="gate-card" onSubmit={onSubmit}>
          <img className="gate-logo" src="/assets/acu-logo.png" alt={t('app.legal')} />
          <h2>{title}</h2>
          {hint ? <p className="muted">{hint}</p> : null}
          {children}
        </form>
        {footer ? <div className="gate-foot">{footer}</div> : null}
      </main>
    </div>
  );
}
