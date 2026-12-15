const box = 'rounded border-l-4 px-3.5 py-2.5 text-sm';

export function FormAlert({ children }) {
  if (!children) return null;
  return <p className={`${box} border-signal bg-signal-wash text-ink`} role="alert">{children}</p>;
}

export function FormWarning({ children }) {
  if (!children) return null;
  return <p className={`${box} border-ochre bg-ochre-wash text-ink`} role="status">{children}</p>;
}

export function FormSuccess({ children }) {
  if (!children) return null;
  return <p className={`${box} border-cylinder bg-cylinder-wash text-ink`} role="status">{children}</p>;
}
