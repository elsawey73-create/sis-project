import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { isNativeApp, screenTitleKey } from '../native/platform';
import NativeShell from '../native/NativeShell';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeSwitcher from './ThemeSwitcher';
import QuickSearch from './QuickSearch';
import ChatWidget from './ChatWidget';
import { Avatar } from './ds';

const PRIMARY = {
  student: [
    ['/student', 'nav.home', true],
    ['/student/registration', 'ui.myCourses'],
    ['/student/schedule', 'nav.schedule'],
    ['/student/attendance', 'nav.attendance'],
    ['/student/grades', 'nav.grades'],
    ['/student/exams', 'portal.exams'],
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
    ['/admin/users', 'nav.users'],
    ['/admin/catalog', 'nav.manageCatalog'],
    ['/admin/rooms', 'portal.rooms'],
    ['/admin/offerings', 'nav.offerings'],
    ['/calendar', 'nav.calendar'],
  ],
  advisor: [
    ['/advisor', 'nav.dashboard', true],
    ['/notifications', 'nav.notifications'],
  ],
};

const MORE = {
  student: [
    ['/student/predictions', 'nav.predictions'],
    ['/student/plan', 'portal.plan'],
    ['/student/gpa', 'portal.gpa'],
    ['/student/work', 'portal.work'],
    ['/catalog', 'nav.catalog'],
    ['/calendar', 'nav.calendar'],
    ['/messages', 'nav.messages'],
    ['/notifications', 'nav.notifications'],
    ['/student/profile', 'profile.edit'],
  ],
  instructor: [
    ['/notifications', 'nav.notifications'],
  ],
  admin: [
    ['/catalog', 'nav.catalog'],
    ['/notifications', 'nav.notifications'],
  ],
  advisor: [
    ['/messages', 'nav.messages'],
  ],
};

const MOBILE = {
  student: [
    ['/student', 'nav.home', true],
    ['/student/schedule', 'nav.schedule'],
    ['/student/attendance', 'nav.attendance'],
    ['/student/grades', 'nav.grades'],
    ['/student/transcript', 'ui.more'],
  ],
  instructor: [
    ['/doctor', 'nav.myCourses', true],
    ['/catalog', 'nav.catalog'],
    ['/messages', 'nav.messages'],
    ['/calendar', 'nav.calendar'],
    ['/notifications', 'ui.more'],
  ],
  admin: [
    ['/admin', 'nav.dashboard', true],
    ['/admin/users', 'nav.users'],
    ['/admin/catalog', 'nav.manageCatalog'],
    ['/admin/rooms', 'portal.rooms'],
    ['/admin/offerings', 'ui.more'],
  ],
  advisor: [
    ['/advisor', 'nav.dashboard', true],
    ['/notifications', 'nav.notifications'],
  ],
};

const PORTAL = {
  student: 'ui.studentPortal',
  instructor: 'ui.instructorPortal',
  admin: 'ui.adminPortal',
  advisor: 'ui.advisorPortal',
};

function Shield() {
  return (
    <span className="v3-shield" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <path d="M12 3 5 6v6c0 4.2 2.8 7.4 7 9 4.2-1.6 7-4.8 7-9V6l-7-3Z" stroke="white" strokeWidth="1.8" />
        <path d="M9 12.2 11 14l4-4" stroke="white" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export default function Layout() {
  if (isNativeApp()) return <NativeShell />;
  return <WebLayout />;
}

function WebLayout() {
  const { user, logout } = useAuth();
  const { t, pick } = useLanguage();
  const location = useLocation();
  const [summary, setSummary] = useState({ notifications: 0, messages: 0 });
  const role = user.role;
  const primary = PRIMARY[role] || PRIMARY.student;
  const more = MORE[role] || [];
  const mobile = MOBILE[role] || primary.slice(0, 5);
  const name = pick(user.full_name_ar, user.full_name_en);
  const title = location.pathname === '/student'
    ? `${t('home.welcome')}, ${String(name || '').split(' ')[0]}`
    : t(screenTitleKey(location.pathname));

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/notifications/summary').then((response) => alive && setSummary(response.data)).catch(() => {});
    load();
    const id = setInterval(load, 30000);
    return () => { alive = false; clearInterval(id); };
  }, [location.pathname]);

  return (
    <div className="v3-app">
      <aside className="v3-side">
        <div className="v3-brand">
          <Shield />
          <div>
            <strong>Unidex</strong>
            <span>{t(PORTAL[role] || 'ui.studentPortal')}</span>
          </div>
        </div>
        <nav className="v3-nav" aria-label={t('nav.menu')}>
          {primary.map(([to, key, end]) => (
            <NavLink key={to + key} to={to} end={!!end}>{t(key)}</NavLink>
          ))}
          {more.length > 0 && (
            <details className="v3-more">
              <summary>{t('ui.more')}</summary>
              {more.map(([to, key]) => <NavLink key={to + key} to={to}>{t(key)}</NavLink>)}
            </details>
          )}
        </nav>
        <div className="v3-user">
          <Avatar name={name} />
          <div>
            <strong>{name}</strong>
            <span>{t('role.' + role)}</span>
          </div>
          <button type="button" className="b b-ghost" onClick={logout}>{t('nav.logout')}</button>
        </div>
      </aside>
      <div className="v3-main">
        <header className="v3-head">
          <div>
            <p className="v3-crumb">{t(PORTAL[role] || 'app.name')} / {title}</p>
            <h1 className="v3-title">{title}</h1>
          </div>
          <div className="v3-head-tools">
            <QuickSearch />
            <NavLink className="v3-icon" to="/notifications" aria-label={t('nav.notifications')}>
              <span aria-hidden="true">🔔</span>
              {summary.notifications > 0 && <span className="v3-dot" />}
            </NavLink>
            <details className="v3-help">
              <summary className="v3-icon" aria-label={t('ui.help')}>?</summary>
              <p>{t('ui.helpBody')}</p>
            </details>
            <ThemeSwitcher />
            <LanguageSwitcher />
          </div>
        </header>
        <div className="v3-body">
          <Outlet />
        </div>
      </div>
      <nav className="v3-bottom" aria-label={t('nav.menu')}>
        {mobile.map(([to, key, end]) => (
          <NavLink key={to + key} to={to} end={!!end}>{t(key)}</NavLink>
        ))}
      </nav>
      <ChatWidget />
    </div>
  );
}
