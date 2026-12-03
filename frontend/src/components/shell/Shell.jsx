import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import api from '../../api/axios';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { isNativeApp } from '../../native/platform';
import NativeShell from '../../native/NativeShell';
import LanguageSwitcher from '../LanguageSwitcher';
import QuickSearch from '../QuickSearch';
import ChatWidget from '../ChatWidget';
import Glyph from './Icons';

const PRIMARY = {
  student: [
    ['/student', 'nav.dashboard', true],
    ['/student/registration', 'nav.courses'],
    ['/student/schedule', 'nav.schedule'],
    ['/student/attendance', 'nav.attendance'],
    ['/student/grades', 'nav.grades'],
    ['/student/transcript', 'nav.transcript'],
  ],
  instructor: [
    ['/doctor', 'nav.dashboard', true],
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
    ['/advisor/radar', 'feat.radar'],
    ['/notifications', 'nav.notifications'],
  ],
  affairs: [
    ['/affairs', 'nav.dashboard', true],
    ['/notifications', 'nav.notifications'],
  ],
  management: [
    ['/management', 'nav.dashboard', true],
    ['/regulations', 'feat.regulations'],
  ],
};

const MORE = {
  student: [
    ['/student/exams', 'portal.exams'],
    ['/student/predictions', 'nav.predictions'],
    ['/student/plan', 'portal.plan'],
    ['/student/gpa', 'portal.gpa'],
    ['/student/work', 'portal.work'],
    ['/student/builder', 'feat.builder'],
    ['/student/what-if', 'feat.whatif'],
    ['/student/audit', 'feat.audit'],
    ['/student/billing', 'feat.billing'],
    ['/student/passport', 'feat.passport'],
    ['/student/waitlist', 'feat.waitlist'],
    ['/catalog', 'nav.catalog'],
    ['/calendar', 'nav.calendar'],
    ['/messages', 'nav.messages'],
    ['/notifications', 'nav.notifications'],
    ['/student/profile', 'profile.edit'],
    ['/student/password', 'password.change'],
  ],
  instructor: [
    ['/notifications', 'nav.notifications'],
  ],
  admin: [
    ['/catalog', 'nav.catalog'],
    ['/admin/curriculum', 'feat.curriculum'],
    ['/admin/regulations', 'feat.regulations'],
    ['/admin/heatmap', 'feat.heatmap'],
    ['/notifications', 'nav.notifications'],
  ],
  advisor: [
    ['/advisor/radar', 'feat.radar'],
  ],
  affairs: [],
  management: [
    ['/regulations', 'feat.regulations'],
  ],
};

const TABS = {
  student: [
    ['/student', 'nav.dashboard', 'home', true],
    ['/student/schedule', 'nav.schedule', 'calendar'],
    ['/student/attendance', 'nav.attendance', 'check'],
    ['/student/grades', 'nav.grades', 'book'],
  ],
  instructor: [
    ['/doctor', 'nav.dashboard', 'home', true],
    ['/catalog', 'nav.catalog', 'book'],
    ['/messages', 'nav.messages', 'doc'],
    ['/calendar', 'nav.calendar', 'calendar'],
  ],
  admin: [
    ['/admin', 'nav.dashboard', 'home', true],
    ['/admin/users', 'nav.users', 'user'],
    ['/admin/catalog', 'nav.courses', 'book'],
    ['/admin/offerings', 'nav.offerings', 'calendar'],
  ],
  advisor: [
    ['/advisor', 'nav.dashboard', 'home', true],
    ['/advisor/radar', 'feat.radar', 'bell'],
    ['/notifications', 'nav.notifications', 'bell'],
  ],
  affairs: [
    ['/affairs', 'nav.dashboard', 'home', true],
    ['/notifications', 'nav.notifications', 'bell'],
  ],
  management: [
    ['/management', 'nav.dashboard', 'home', true],
    ['/regulations', 'feat.regulations', 'book'],
  ],
};

function activeTab(to, end, pathname) {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

export default function Shell() {
  if (isNativeApp()) return <NativeShell />;
  return <WebShell />;
}

function WebShell() {
  const { user, logout } = useAuth();
  const { t, pick } = useLanguage();
  const location = useLocation();
  const [summary, setSummary] = useState({ notifications: 0, messages: 0 });
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const role = user.role;
  const primary = PRIMARY[role] || PRIMARY.student;
  const more = MORE[role] || [];
  const tabs = TABS[role] || TABS.student;
  const name = pick(user.full_name_ar, user.full_name_en);
  const year = new Date().getFullYear();

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/notifications/summary').then((response) => alive && setSummary(response.data)).catch(() => {});
    load();
    const id = setInterval(load, 30000);
    return () => { alive = false; clearInterval(id); };
  }, [location.pathname]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="acu">
      <header className="acu-nav">
        <div className="acu-brand">
          <img src="/assets/acu-crest.png" alt="" />
          <span className="acu-rule" aria-hidden="true" />
          <span className="acu-wordmark">{t('app.wordmark')}</span>
        </div>
        <nav className="acu-links" aria-label={t('nav.menu')}>
          {primary.map(([to, key, end]) => (
            <NavLink key={to} to={to} end={!!end}>{t(key)}</NavLink>
          ))}
        </nav>
        <div className="acu-tools">
          <NavLink className="acu-bell" to="/notifications" aria-label={t('nav.notifications')}>
            <Glyph name="bell" />
            {summary.notifications > 0 && <span className="acu-dot" />}
          </NavLink>
          <div className="acu-user" ref={menuRef}>
            <button type="button" className="acu-user-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
              <span className="acu-avatar"><Glyph name="user" /></span>
              <span className="acu-user-name">{name}</span>
              <Glyph name="chevron" className="acu-chev" />
            </button>
            {open && (
              <div className="acu-menu" role="menu">
                <div className="who">
                  <strong>{name}</strong>
                  <span>{t('role.' + role)}{user.student?.student_code ? ` · ${user.student.student_code}` : user.login_id ? ` · ${user.login_id}` : ''}</span>
                </div>
                {(role === 'admin' || role === 'instructor') && (
                  <div className="menu-search"><QuickSearch /></div>
                )}
                {more.map(([to, key]) => (
                  <NavLink key={to + key} to={to} role="menuitem">{t(key)}</NavLink>
                ))}
                <div className="row" style={{ padding: '6px 8px' }}><LanguageSwitcher /></div>
                <button type="button" className="menu-item" onClick={logout}>{t('nav.logout')}</button>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="acu-main">
        <div key={location.pathname} className="page-stage">
          <Outlet />
        </div>
      </main>
      <footer className="acu-foot">© {year} {t('app.legal')}. {t('footer.rights')}</footer>
      <nav className="acu-tabs" aria-label={t('nav.menu')}>
        {tabs.map(([to, key, icon, end]) => (
          <NavLink key={to} to={to} end={!!end} className={({ isActive }) => (isActive || activeTab(to, end, location.pathname) ? 'active' : undefined)}>
            <Glyph name={icon} />
            {t(key)}
          </NavLink>
        ))}
        <button type="button" className={open ? 'active' : undefined} onClick={() => setOpen(true)}>
          <Glyph name="more" />
          {t('ui.more')}
        </button>
      </nav>
      <ChatWidget />
    </div>
  );
}
