import { Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Bell, List, MagnifyingGlass, SignOut, X } from '@phosphor-icons/react';
import { Brand } from '../components/Brand.jsx';
import { controlClass, SkeletonLines } from '../components/ui.jsx';
import { useLive } from '../hooks/useLive.js';
import { useAuth } from '../context/auth.jsx';
import { NAVIGATION } from '../routes/navigation.js';
import { api } from '../services/api.js';
import { LegalLinks } from './LegalLinks.jsx';

function useVisibleNavigation() {
  const { can, user } = useAuth();
  return NAVIGATION.filter((item) => !item.role || user.roles.includes(item.role)).filter((item) => (!item.permission || item.permission.some(can)) && !(item.notForAdmin && can('payroll.manage')));
}

function Sidebar({ items }) {
  return (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            `rounded-control flex items-center gap-3 px-3 py-2 text-sm ${isActive ? 'bg-navy-soft text-surface font-semibold' : 'text-slate-200'}`
          }
        >
          {({ isActive }) => (
            <>
              <Icon size={20} weight={isActive ? 'fill' : 'regular'} />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

// Searches pages for everyone, and people for those allowed to read users.
function GlobalSearch({ items }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);

  const people = useQuery({
    queryKey: ['users', 'search', term],
    queryFn: () => api.get('/users', { search: term, pageSize: 5 }),
    enabled: can('users.read') && term.length >= 2,
  });

  const results = [
    ...items.filter((i) => i.label.toLowerCase().includes(text.trim().toLowerCase())).map((i) => ({ key: i.to, label: i.label, detail: 'Page', to: i.to })),
    ...(term.length >= 2 ? (people.data?.items ?? []) : []).map((u) => ({
      key: u.id,
      label: u.fullName,
      detail: u.email,
      to: `/users?search=${encodeURIComponent(u.email)}`,
    })),
  ];

  const go = (to) => {
    setOpen(false);
    setText('');
    navigate(to);
  };

  return (
    <div
      className="relative w-full max-w-sm"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      <MagnifyingGlass size={16} className="pointer-events-none absolute top-2.5 left-2.5 text-slate-500" />
      <input
        type="search"
        aria-label="Search"
        placeholder="Search"
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => e.key === 'Enter' && results[0] && go(results[0].to)}
        className={`${controlClass} pl-8`}
      />
      {open && text.trim() && (
        <ul className="rounded-panel border-line-strong bg-surface absolute z-20 mt-1 w-full list-none border p-1">
          {results.length === 0 && <li className="px-2 py-2 text-sm text-slate-500">{people.isFetching ? 'Searching' : 'No matches'}</li>}
          {results.map((r) => (
            <li key={r.key}>
              <button type="button" onClick={() => go(r.to)} className="hover:bg-muted rounded-control flex w-full cursor-pointer justify-between gap-3 px-2 py-1.5 text-left text-sm">
                <span>{r.label}</span>
                <span className="truncate text-slate-500">{r.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Checked once a minute and whenever the page is opened again.
function NotificationBell() {
  const inbox = useQuery({ queryKey: ['inbox', 'unread'], queryFn: () => api.get('/notifications', { pageSize: 1 }), refetchInterval: 60_000 });
  const unread = inbox.data?.unread ?? 0;
  const label = unread ? `Messages, ${unread} unread` : 'Messages';
  return (
    <Link to="/messages" aria-label={label} title={label} className="rounded-control border-line-strong flex items-center gap-1 border p-1.5 text-xs font-semibold">
      <Bell size={18} />
      {unread > 0 && <span className="text-accent">{unread > 99 ? '99+' : unread}</span>}
    </Link>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const items = useVisibleNavigation();
  useLive(user.id);
  const current = items.find((i) => i.to !== '/' && pathname.startsWith(i.to));

  useEffect(() => setMenuOpen(false), [pathname]);
  useEffect(() => {
    document.title = `${current?.label ?? 'Overview'} | ${user.school.name}`;
  }, [current, user.school.name]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className={`bg-navy fixed inset-y-0 left-0 z-30 w-60 flex-col lg:sticky lg:top-0 lg:flex lg:h-dvh ${menuOpen ? 'flex' : 'hidden'}`}>
        <div className="flex items-center justify-between px-4 py-4">
          <Brand onDark />
          <button type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu" className="text-surface cursor-pointer lg:hidden">
            <X size={20} />
          </button>
        </div>
        <div className="border-navy-soft border-y px-5 py-3">
          <p className="text-surface m-0 text-sm font-semibold">{user.school.name}</p>
          <p className="m-0 text-xs text-slate-300">Code: {user.school.code}</p>
        </div>
        <Sidebar items={items} />
      </aside>
      {menuOpen && <button type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} className="bg-navy/40 fixed inset-0 z-20 lg:hidden" />}

      <div className="flex min-w-0 flex-col">
        <header className="border-line bg-surface sticky top-0 z-10 flex items-center gap-3 border-b px-4 py-2.5 lg:px-6">
          <button type="button" onClick={() => setMenuOpen(true)} aria-label="Open menu" className="cursor-pointer lg:hidden">
            <List size={22} />
          </button>
          <GlobalSearch items={items} />
          <div className="ml-auto flex items-center gap-3">
            <NotificationBell />
            <Link to="/account" className="hidden text-right leading-tight sm:block">
              <span className="text-navy block text-sm font-semibold">{user.fullName}</span>
              <span className="block text-xs text-slate-500">{user.email}</span>
            </Link>
            <button type="button" onClick={logout} aria-label="Sign out" title="Sign out" className="rounded-control border-line-strong cursor-pointer border p-1.5">
              <SignOut size={18} />
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 lg:px-6">
          <nav aria-label="Breadcrumb" className="mb-2 text-xs text-slate-500">
            <Link to="/" className="hover:underline">Overview</Link>
            {current && <span aria-current="page"> / {current.label}</span>}
          </nav>
          <Suspense fallback={<SkeletonLines lines={8} />}>
            <Outlet />
          </Suspense>
        </main>
        <footer className="border-line border-t px-4 py-3 lg:px-6">
          <LegalLinks />
        </footer>
      </div>
    </div>
  );
}
