import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, LogOut, Menu, Package, CalendarDays, UserCog, Users, X } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { moduleAdminNav } from '@/modules/registry';

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const link = ({ isActive }: { isActive: boolean }) => (isActive ? 'nav-link active' : 'nav-link');

  return (
    <div className="shell">
      <a className="skip-admin" href="#content">Skip to content</a>
      <aside className={open ? 'side side-open' : 'side'} aria-label="Sidebar">
        <div className="brand">DAWLX<small>Lead desk</small></div>
        <nav aria-label="Main" onClick={() => setOpen(false)}>
          <NavLink to="/admin" end className={link}><LayoutDashboard size={18} />Overview</NavLink>
          <NavLink to="/admin/leads" className={link}><Users size={18} />Leads</NavLink>
          {/* Other modules: shown disabled so the shell matches the SRS admin navigation */}
          <NavLink to="/admin/content" className={link}><CalendarDays size={18} />Content calendar</NavLink>
          {(user?.role === 'admin' || user?.role === 'super_admin') && <NavLink to="/admin/staff" className={link}><UserCog size={18} />Staff</NavLink>}
          {moduleAdminNav.filter((n) => !n.adminOnly || user?.role === 'admin' || user?.role === 'super_admin').map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.icon ?? <Package size={18} />}{n.label}</NavLink>)}
        </nav>
        <div className="side-foot">
          <div><b>{user?.name}</b><span>{user?.email}</span></div>
          <button className="icon-btn light" onClick={logout} aria-label="Sign out"><LogOut size={18} /></button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu" onClick={() => setOpen((o) => !o)} aria-label="Toggle navigation">{open ? <X size={20} /> : <Menu size={20} />}</button>
          <span className="topbar-brand">DAWLX</span>
        </header>
        <main className="page" id="content"><Outlet /></main>
      </div>
    </div>
  );
}
