import { CircleHelp, FolderKanban, Images, Inbox, Newspaper, Package, Search, ShoppingCart, Users, UsersRound } from 'lucide-react';

/** The admin areas a Permission can be granted for; ids match `src/server/staff/permissions.js`. */
export const areas = [
  { id: 'products', label: 'Products', icon: Package },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'blog', label: 'Blog', icon: Newspaper },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'gallery', label: 'Gallery', icon: Images },
  { id: 'team', label: 'Team', icon: UsersRound },
  { id: 'faqs', label: 'FAQs', icon: CircleHelp },
  { id: 'seo', label: 'SEO', icon: Search },
  { id: 'enquiries', label: 'Enquiries', icon: Inbox },
];

export const canView = (staff, area) => Boolean(staff.permissions[area]);
export const canEdit = (staff, area) => staff.permissions[area] === 'edit';
