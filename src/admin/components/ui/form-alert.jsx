export function FormAlert({ children }) {
  if (!children) return null;
  return <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800" role="alert">{children}</p>;
}

export function FormWarning({ children }) {
  if (!children) return null;
  return <p className="rounded-xl bg-amber/20 px-3.5 py-2.5 text-sm text-ink" role="status">{children}</p>;
}

export function FormSuccess({ children }) {
  if (!children) return null;
  return <p className="rounded-xl bg-sage px-3.5 py-2.5 text-sm text-forest" role="status">{children}</p>;
}
