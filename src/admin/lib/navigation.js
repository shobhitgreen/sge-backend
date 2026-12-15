import { FileText, History, ImageIcon, LayoutDashboard, Settings, ShieldCheck, UsersRound } from 'lucide-react';
import { areas, canView, canViewImages } from './areas.js';

const byId = Object.fromEntries(areas.map((area) => [area.id, { ...area, permission: area.id }]));
const home = { id: 'dashboard', label: 'Home', href: '/admin', icon: LayoutDashboard };
const blogs = { ...byId.blog, label: 'Blogs', href: '/admin/blogs' };

export const navigation = [
  { label: 'Overview', items: [home] },
  { label: 'Content', items: [
    blogs, byId.faqs, byId.gallery, byId.team,
    { id: 'pages', label: 'Pages', icon: FileText, permission: 'seo' },
    { id: 'images', label: 'Images', icon: ImageIcon, available: canViewImages },
  ] },
  { label: 'Catalog', items: [byId.products, byId.projects] },
  { label: 'Sales', items: [byId.orders, byId.customers, byId.enquiries] },
  { label: 'Marketing', items: [byId.seo] },
  { label: 'Settings', items: [
    { id: 'staff', label: 'Staff', icon: UsersRound, superAdmin: true },
    { id: 'roles', label: 'Roles', icon: ShieldCheck, superAdmin: true },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'activity', label: 'Activity log', icon: History, superAdmin: true },
  ] },
].map(({ label, items }) => ({ label, items: items.map((item) => ({ href: '/admin/' + item.id, ...item })) }));

export const destinations = Object.fromEntries(navigation.flatMap(({ items }) => items.map((item) => [item.id, item])));

export function mayOpen(staff, item) {
  if (item.superAdmin) return staff.isSuperAdmin;
  if (item.permission) return canView(staff, item.permission);
  return item.available?.(staff) ?? true;
}

export function groupsFor(staff) {
  return navigation.map(({ label, items }) => ({ label, items: items.filter((item) => mayOpen(staff, item)) }))
    .filter(({ items }) => items.length);
}
