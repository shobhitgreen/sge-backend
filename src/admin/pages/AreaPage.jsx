import { Eye, Plus } from 'lucide-react';
import { PageHeader } from '@/components/AdminLayout.jsx';
import { Button } from '@/components/ui/button.jsx';
import { canEdit } from '@/lib/areas';

/** Stands in for an area until its management screens are built; edit controls appear only with edit rights. */
export function AreaPage({ staff, area }) {
  const editable = canEdit(staff, area.id);
  return (
    <>
      <PageHeader title={area.label} description={`The ${area.label} screens are coming in a later update.`}>
        {editable
          ? <Button variant="forest" disabled><Plus className="size-4" aria-hidden="true" />Add</Button>
          : <span className="inline-flex items-center gap-1.5 rounded-full bg-sage px-3 py-1.5 text-sm font-semibold text-forest"><Eye className="size-4" aria-hidden="true" />View only</span>}
      </PageHeader>
    </>
  );
}
