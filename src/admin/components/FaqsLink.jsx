import { MessageCircleQuestion } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button.jsx';
import { canView } from '@/lib/areas';
import { Link, queryHref } from '@/lib/route.jsx';

/**
 * Opens the FAQs screen at one FAQ place, such as `product:<id>`, for Staff members who can view FAQs.
 * @param {{ staff: object, place: string, name: string }} props
 */
export function FaqsLink({ staff, place, name }) {
  if (!canView(staff, 'faqs')) return null;
  return (
    <Link href={queryHref('/admin/faqs', { scope: place.split(':')[0], place })} aria-label={`FAQs for ${name}`} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
      <MessageCircleQuestion className="size-4" aria-hidden="true" />FAQs
    </Link>
  );
}
