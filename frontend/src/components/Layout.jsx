import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { isNativeApp, screenTitleKey } from '../native/platform';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeSwitcher from './ThemeSwitcher';
import QuickSearch from './QuickSearch';
import ChatWidget from './ChatWidget';
import QrScanner from '../native/QrScanner';

const LINKS = {
  student: [
    ['/student', 'nav.home', true],
    ['/student/registration', 'nav.courses'],
    ['/student/schedule', 'nav.schedule'],
    ['/student/attendance', 'nav.attendance'],
    ['/student/grades', 'nav.grades'],
    ['/student/transcript', 'nav.transcript'],
  ],
  instructor: [
    ['/doctor', 'nav.myCourses', true],
    ['/catalog', 'nav.catalog'],
    ['/calendar', 'nav.calendar'],
    ['/messages', 'nav.messages'],
  ],
  admin: [
    ['/admin', 'nav.dashboard', true],
    ['/admin/catalog', 'nav.manageCatalog'],
    ['/admin/offerings', 'nav.offerings'],
    ['/admin/users', 'nav.users'],
    ['/admin/rooms', 'portal.rooms'],
  ],
  advisor: [
    ['/advisor', 'nav.dashboard', true],
    ['/notifications', 'nav.notifications'],
  ],
};

const MORE = {
  student: [
    ['/student/exams', 'portal.exams'],
    ['/student/plan', 'portal.plan'],
    ['/student/gpa', 'portal.gpa'],
    ['/student/work', 'portal.work'],
    ['/student/predictions', 'nav.predictions'],
    ['/catalog', 'nav.catalog'],
    ['/calendar', 'nav.calendar'],
    ['/messages', 'nav.messages'],
    ['/student/profile', 'profile.edit'],
  ],
  instructor: [['/notifications', 'nav.notifications']],
  admin: [['/calendar', 'nav.calendar'], ['/catalog', 'nav.catalog']],
  advisor: [['/messages', 'nav.messages']],
};

const TABS = {
  student: [['/student', 'nav.home', true], ['/student/schedule', 'nav.schedule'], ['/student/attendance', 'nav.attendance'], ['/student/grades', 'nav.grades']],
  instructor: [['/doctor', 'nav.myCourses', true], ['/catalog', 'nav.catalog'], ['/messages', 'nav.messages'], ['/calendar', 'nav.calendar']],
  admin: [['/admin', 'nav.dashboard', true], ['/admin/users', 'nav.users'], ['/admin/catalog', 'nav.manageCatalog'], ['/admin/rooms', 'portal.rooms']],
  advisor: [['/advisor', 'nav.dashboard', true], ['/notifications', 'nav.notifications']],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const { t, lang, pick } = useLanguage();
  const location = useLocation();
  const [summary, setSummary] = useState({ notifications: 0, messages: 0 });
  const [menu, setMenu] = useState(false);
  const [scanning, setScanning] = useState(false);
  const role = user.role;
  const links = LINKS[role] || LINKS.student;
  const more = MORE[role] || [];
  const tabs = TABS[role] || links.slice(0, 4);
  const name = pick(user.full_name_ar, user.full_name_en);
  const home = links[0][0];

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/notifications/summary').then((r) => alive && setSummary(r.data)).catch(() => {});
    load();
    const id = setInterval(load, 30000);
    return () => { alive = false; clearInterval(id); };
  }, [location.pathname]);

  useEffect(() => {
    if (!isNativeApp()) return undefined;
    const open = () => setScanning(true);
    window.addEventListener('unidex-open-scan', open);
    return () => window.removeEventListener('unidex-open-scan', open);
  }, []);

  return (
    <div className="acu-app">
      <header className="acu-nav">
        <NavLink className="acu-brand" to={home}>
          <img src="/assets/acu-logo.png" alt="" />
          <div>
            <strong>{lang === 'ar' ? t('app.nameAr') : 'AHRAM CANADIAN'}</strong>
            <span>{lang === 'ar' ? 'ACU' : 'UNIVERSITY'}</span>
          </div>
        </NavLink>
        <span className="acu-nav-rule" aria-hidden="true" />
        <nav className="acu-links" aria-label={t('nav.menu')}>
          {links.map(([to, key, end]) => (
            <NavLink key={to} to={to} end={!!end}>{t(key)}</NavLink>
          ))}
        </nav>
        <div className="acu-nav-end">
          <QuickSearch />
          <NavLink className="acu-bell" to="/notifications" aria-label={t('nav.notifications')}>
            <span aria-hidden="true">🔔</span>
            {summary.notifications > 0 && <i />}
          </NavLink>
          <div className="acu-user">
            <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu}>
              <span className="acu-avatar">{(name || 'A').trim().charAt(0)}</span>
              <span>{name}</span>
            </button>
            {menu && (
              <div className="acu-menu">
                <div className="row" style={{ padding: 8 }}><ThemeSwitcher /><LanguageSwitcher /></div>
                {more.map(([to, key]) => <NavLink key={to} to={to} onClick={() => setMenu(false)}>{t(key)}</NavLink>)}
                <button type="button" onClick={logout}>{t('nav.logout')}</button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="acu-main">
        <Outlet />
      </main>
      <footer className="acu-foot">© {new Date().getFullYear()} {t('app.short')} · {t(screenTitleKey(location.pathname))}</footer>
      <nav className="acu-tabs" aria-label={t('nav.menu')}>
        {tabs.map(([to, key, end]) => <NavLink key={to} to={to} end={!!end}>{t(key)}</NavLink>)}
        <button type="button" onClick={() => setMenu(true)}>{t('ui.more')}</button>
      </nav>
      {scanning && <QrScanner onClose={() => setScanning(false)} />}
      <ChatWidget />
    </div>
  );
}
