import { Link, Outlet } from 'react-router';
import { Brand } from '../components/Brand.jsx';
import { LegalLinks } from './LegalLinks.jsx';

export function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-line bg-surface border-b px-4 py-3 sm:px-8">
        <Link to="/login">
          <Brand />
        </Link>
      </header>
      <main className="flex-1 px-4 py-8 sm:px-8">
        <Outlet />
      </main>
      <footer className="border-line border-t px-4 py-4 sm:px-8">
        <LegalLinks />
      </footer>
    </div>
  );
}
