import { Link } from 'react-router';

export const LEGAL_LINKS = [
  ['terms', 'Terms of Service'],
  ['privacy', 'Privacy Policy'],
  ['cookies', 'Cookie Policy'],
  ['data-protection', 'Data protection'],
  ['support', 'Support and data requests'],
];

export function LegalLinks() {
  return (
    <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {LEGAL_LINKS.map(([slug, label]) => (
        <Link key={slug} to={`/legal/${slug}`} className="text-slate-500 hover:underline">
          {label}
        </Link>
      ))}
    </nav>
  );
}
