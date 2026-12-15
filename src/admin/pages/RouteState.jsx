import { buttonVariants } from '@/components/ui/button.jsx';
import { EmptyState, PageHeader } from '@/components/ui/admin-primitives.jsx';
import { Link } from '@/lib/route.jsx';

export function RouteState({ denied = false, title, description }) {
  const heading = title ?? (denied ? 'Permission required' : 'Page not found');
  const explanation = description ?? (denied ? 'Ask the Super Admin for access to this area.' : 'Check the address or choose a section from the sidebar.');
  return <>
    <PageHeader title={heading} />
    <EmptyState title={denied ? 'Access restricted' : 'Choose another page'} description={explanation}>
      <Link href="/admin" className={buttonVariants({ size: 'sm' })}>Back to Home</Link>
    </EmptyState>
  </>;
}
