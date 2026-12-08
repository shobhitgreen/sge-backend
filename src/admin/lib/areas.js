import { CircleHelp, FolderKanban, Images, Inbox, Newspaper, Package, Search, ShoppingCart, Users, UsersRound } from 'lucide-react';
import { areas as areaIds } from '../../server/staff/permissions.js';

const presentation = {
  products: { label: 'Products', icon: Package },
  orders: { label: 'Orders', icon: ShoppingCart },
  customers: { label: 'Customers', icon: Users },
  blog: { label: 'Blog', icon: Newspaper },
  projects: { label: 'Projects', icon: FolderKanban },
  gallery: { label: 'Gallery', icon: Images },
  team: { label: 'Team', icon: UsersRound },
  faqs: { label: 'FAQs', icon: CircleHelp },
  seo: { label: 'SEO', icon: Search },
  enquiries: { label: 'Enquiries', icon: Inbox },
};

/** The admin areas a Permission can be granted for, in the server's order. */
export const areas = areaIds.map((id) => ({ id, ...presentation[id] }));

export const canView = (staff, area) => Boolean(staff.permissions[area]);
export const canEdit = (staff, area) => staff.permissions[area] === 'edit';

/** Images are shared by every area, so any Permission lets you browse them and any edit rights let you change them. */
export const canViewImages = (staff) => areaIds.some((area) => canView(staff, area));
export const canEditImages = (staff) => areaIds.some((area) => canEdit(staff, area));
