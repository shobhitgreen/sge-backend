import { PageHeader } from '@/components/AdminLayout.jsx';
import { areas, canView } from '@/lib/areas';

export function Dashboard({ staff }) {
  const visible = areas.filter((area) => canView(staff, area.id));
  return (
    <>
      <PageHeader title="Dashboard" description="You're signed in. Each area's management screens will appear here as they're added." />
      {visible.length === 0 && !staff.isSuperAdmin && (
        <p className="max-w-prose rounded-xl border border-border bg-card px-4 py-3 text-sm">
          You don't have Permission for any area yet. Ask the Super Admin to grant you Permissions.
        </p>
      )}
    </>
  );
}
