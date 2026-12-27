import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import '../../admin.css';
import Icon from '../../components/Icon.jsx';
import { Loader } from '../../components/ui.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { supabase } from '../../lib/supabase.js';
import { ROLES, SECTIONS, can } from '../../lib/admin.js';
import Dashboard from './Dashboard.jsx';
import Users from './Users.jsx';
import Listings from './Listings.jsx';
import Rentals from './Rentals.jsx';
import Questions from './Questions.jsx';
import Reports from './Reports.jsx';
import Finance from './Finance.jsx';
import Staff from './Staff.jsx';
import Content from './Content.jsx';
import Emails from './Emails.jsx';
import Tickets from './Tickets.jsx';
import Errors from './Errors.jsx';

function Denied({ signedIn }) {
  return (
    <main className="adm-denied">
      <img src={import.meta.env.BASE_URL + 'brand/logo_full.png'} alt="LiDress Showroom" style={{ width: 200 }} />
      <h1 className="h1">ממשק הניהול מיועד לצוות LiDress</h1>
      <p className="muted">{signedIn ? 'לחשבון הזה אין הרשאת צוות. מנהלת יכולה להוסיף אותך במסך "צוות".' : 'צריך להתחבר עם חשבון צוות.'}</p>
      <div className="row gap10">
        {!signedIn && <Link to="/login?next=/admin" className="btn btn-primary">כניסה</Link>}
        <Link to="/" className="btn btn-outline">לאתר</Link>
      </div>
    </main>
  );
}

function Guard({ roles, children }) {
  const role = useAuth().profile?.staff_role;
  if (!can(role, ...roles)) return <div className="adm-card">אין לתפקיד שלך גישה למסך הזה.</div>;
  return children;
}

export default function AdminShell() {
  const { user, profile, ready, signOut } = useAuth();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const [counts, setCounts] = useState({});
  const role = profile?.staff_role;

  useEffect(() => {
    if (!can(role, 'manager', 'service')) return;
    Promise.all([
      supabase.from('reports').select('id', { count: 'exact', head: true }).neq('status', 'closed'),
      supabase.from('rentals').select('id', { count: 'exact', head: true }).eq('status', 'disputed'),
      supabase.rpc('admin_errors'),
    ]).then(([a, b, c]) => setCounts({ '/admin/reports': a.count || 0, '/admin/disputes': b.count || 0, '/admin/errors': c.data?.length || 0 }));
  }, [role, pathname]);

  if (!ready || (user && !profile)) return <Loader />;
  if (!user) return <Navigate to="/login?next=/admin" replace />;
  if (!role) return <Denied signedIn />;

  const sections = SECTIONS.filter((s) => s.roles.includes(role));
  const S = (path, roles, el) => <Route path={path} element={<Guard roles={roles}>{el}</Guard>} />;

  return (
    <div className="adm" dir="rtl" lang="he">
      <aside className="adm-side">
        <div className="adm-brand">
          <img src={import.meta.env.BASE_URL + 'brand/logo_word.png'} alt="LiDress" />
          <span>ניהול</span>
        </div>
        <nav className="adm-nav" aria-label="ניווט ניהול">
          {sections.map((s) => (
            <NavLink key={s.to} to={s.to} end={s.end}>
              <Icon name={s.icon} size={20} />
              <span>{s.label}</span>
              {counts[s.to] > 0 && <span className="count" aria-label={`${counts[s.to]} פתוחים`}>{counts[s.to]}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="adm-me">
          <strong>{profile.first_name}</strong>
          <span className="muted">{ROLES[role]}</span>
          <Link to="/" className="btn-link">לאתר</Link>
          <button type="button" className="btn-link muted" onClick={async () => { await signOut(); nav('/'); }}>יציאה</button>
        </div>
      </aside>
      <main className="adm-main">
        <Routes>
          <Route index element={<Dashboard />} />
          {S('users', ['manager', 'service'], <Users />)}
          {S('listings', ['manager', 'service', 'content'], <Listings />)}
          {S('rentals', ['manager', 'service', 'finance'], <Rentals key="rentals" />)}
          {S('disputes', ['manager', 'service'], <Rentals key="disputes" disputes />)}
          {S('questions', ['manager', 'service'], <Questions />)}
          {S('reports', ['manager', 'service'], <Reports />)}
          {S('tickets', ['manager', 'service'], <Tickets />)}
          {S('errors', ['manager', 'service'], <Errors />)}
          {S('finance', ['manager', 'finance'], <Finance />)}
          {S('staff', ['manager'], <Staff />)}
          {S('content', ['manager', 'content'], <Content />)}
          {S('emails', ['manager', 'content'], <Emails />)}
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  );
}
