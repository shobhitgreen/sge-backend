import { SidePanel } from '@/components/ui/admin-primitives.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';

export function EditorWorkspace({ onSubmit, children, side, settings, actions, status, error, pending, noValidate }) {
  return (
    <form onSubmit={onSubmit} noValidate={noValidate} aria-busy={pending} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(15rem,20rem)]">
      <div className="grid min-w-0 content-start gap-4">{children}</div>
      {(side || settings) && <div className="grid min-w-0 content-start gap-4">
        {settings ?? (side && <SidePanel title="Publishing">{side}</SidePanel>)}
      </div>}
      <div className="sticky bottom-0 z-10 grid gap-2 rounded-md border border-border bg-panel px-3 py-2 shadow-sm lg:col-span-2">
        <FormAlert>{error}</FormAlert>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted" role="status">{status}</p>
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        </div>
      </div>
    </form>
  );
}

export function EditorActions({ pending, dirty, publishable, onPreview, onDiscard }) {
  const compact = 'max-sm:px-2 max-sm:text-xs';
  return <>
    <Button type="button" size="sm" className={compact} variant="ghost" onClick={onDiscard} disabled={pending || !dirty}>Discard</Button>
    <Button type="button" size="sm" className={compact} onClick={onPreview} disabled={pending}>Preview</Button>
    <Button type="submit" size="sm" className={compact} name="intent" value="save" disabled={pending || !dirty}>Save draft</Button>
    <Button type="submit" size="sm" className={compact} name="intent" value="publish" variant="primary" disabled={pending || !publishable}>Publish</Button>
  </>;
}
