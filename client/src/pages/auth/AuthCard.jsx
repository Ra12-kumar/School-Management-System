export function AuthCard({ title, intro, children, footer }) {
  return (
    <div className="mx-auto w-full max-w-md">
      <h1 className="m-0 text-2xl font-semibold">{title}</h1>
      {intro && <p className="mt-1 text-sm text-slate-500">{intro}</p>}
      <div className="rounded-panel border-line bg-surface mt-4 border p-5">{children}</div>
      {footer && <div className="mt-3 text-sm">{footer}</div>}
    </div>
  );
}
