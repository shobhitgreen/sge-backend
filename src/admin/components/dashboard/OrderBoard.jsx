import { useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, GripVertical, Package } from 'lucide-react';
import { OrderStatusBadge, OrderStatusDialog, orderStatusAction, orderStatusName } from '@/components/OrderStatusDialog.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert, FormSuccess } from '@/components/ui/form-alert.jsx';
import { api } from '@/lib/api';
import { setAdminData, updateDashboardCount } from '@/lib/admin-cache.js';
import { formatCount, timeAgo, wholePaise } from '@/lib/dashboard.js';
import { Link } from '@/lib/route.jsx';
import { cn } from '@/lib/utils';
import { canStaffCancel, nextOrderStatus } from '../../../server/orders/status.js';

const columns = /** @type {const} */ (['placed', 'confirmed', 'shipped', 'delivered', 'cancelled']);
const finished = new Set(['delivered', 'cancelled']);
/** Delivered and Cancelled ask for confirmation first, the same as on the Orders page. */
const confirmFirst = new Set(['delivered', 'cancelled']);
const columnHint = { placed: 'Waiting to confirm', confirmed: 'Ready to ship', shipped: 'On the way', delivered: 'Last 7 days', cancelled: 'Last 7 days' };
const boardPath = '/admin/dashboard/board';

/** @param {string} status */
const targetsFrom = (status) => [nextOrderStatus[status], canStaffCancel(status) ? 'cancelled' : null].filter(Boolean);

/** Moves a card between columns in the cached board so the change shows before the server answers. */
function moveCard(orderNumber, from, to) {
  setAdminData(boardPath, (board) => {
    if (!board) return board;
    const card = board.columns[from].orders.find((order) => order.orderNumber === orderNumber);
    if (!card) return board;
    const moved = { ...card, status: to, statusSince: new Date().toISOString() };
    return { ...board, columns: {
      ...board.columns,
      [from]: { total: Math.max(0, board.columns[from].total - 1), orders: board.columns[from].orders.filter((order) => order !== card) },
      [to]: { total: board.columns[to].total + 1, orders: finished.has(to) ? [moved, ...board.columns[to].orders] : [...board.columns[to].orders, moved] },
    } };
  });
}

/**
 * Open Orders by fulfilment status. Staff with edit Permission drag a card one step forward, or use its button.
 * @param {{ board: { columns: Record<string, { total: number, orders: any[] }> }, editable: boolean, now: number, onRefresh: () => void }} props
 */
export function OrderBoard({ board, editable, now, onRefresh }) {
  const [dragging, setDragging] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
  const allowed = dragging ? targetsFrom(dragging.status) : [];

  async function change(order, to) {
    if (confirmFirst.has(to)) {
      setDialog({ order, target: to });
      return;
    }
    setNotice(null);
    setSaving(order.orderNumber);
    moveCard(order.orderNumber, order.status, to);
    try {
      await api(`/admin/orders/${encodeURIComponent(order.orderNumber)}/status`, { method: 'PUT', body: { status: to } });
      if (order.status === 'placed') updateDashboardCount('placedOrders', -1);
      setNotice({ text: `${order.orderNumber} moved to ${orderStatusName[to]}.` });
    } catch (failure) {
      moveCard(order.orderNumber, to, order.status);
      onRefresh();
      setNotice({ text: `${order.orderNumber} stayed in ${orderStatusName[order.status]}. ${failure.message}`, error: true });
    } finally {
      setSaving(null);
    }
  }

  return <>
    <div className="grid gap-2 px-4" aria-live="polite">
      {notice && (notice.error ? <FormAlert>{notice.text}</FormAlert> : <FormSuccess>{notice.text}</FormSuccess>)}
    </div>
    <DndContext sensors={sensors} accessibility={{ announcements, screenReaderInstructions }}
      onDragStart={({ active }) => setDragging(active.data.current.order)}
      onDragCancel={() => setDragging(null)}
      onDragEnd={({ active, over }) => {
        setDragging(null);
        const order = active.data.current.order;
        if (over && targetsFrom(order.status).includes(over.id)) void change(order, over.id);
      }}>
      <div className="grid snap-x snap-mandatory auto-cols-[minmax(15.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto px-4 pb-4 xl:grid-flow-row xl:grid-cols-5 xl:overflow-visible">
        {columns.map((status) => <Column key={status} status={status} column={board.columns[status]} now={now} editable={editable}
          saving={saving} dragging={dragging} droppable={allowed.includes(status)} onAdvance={change} />)}
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}>
        {dragging && <Card order={dragging} now={now} lifted />}
      </DragOverlay>
    </DndContext>
    {dialog && <OrderStatusDialog {...dialog} onClose={() => setDialog(null)} onRefresh={onRefresh}
      onDone={(text, error) => { setNotice({ text, error }); setDialog(null); onRefresh(); }} />}
  </>;
}

function Column({ status, column, now, editable, saving, dragging, droppable, onAdvance }) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled: !droppable });
  const hidden = column.total - column.orders.length;
  const dimmed = dragging && !droppable && dragging.status !== status;
  return <section ref={setNodeRef} aria-labelledby={`board-${status}`}
    className={cn('flex min-h-48 snap-start flex-col rounded-md border bg-background transition-[border-color,background-color,opacity] duration-200',
      droppable ? 'border-dashed border-cylinder' : 'border-transparent', isOver && 'bg-cylinder-wash', dimmed && 'opacity-45')}>
    <header className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
      <div>
        <h3 id={`board-${status}`} className="flex items-center gap-2 text-sm font-bold"><OrderStatusBadge status={status} /></h3>
        <p className="mt-1 text-xs text-muted">{columnHint[status]}</p>
      </div>
      <motion.span key={column.total} initial={{ scale: 1.25, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }}
        className="admin-count" aria-label={`${column.total} orders`}>{formatCount(column.total)}</motion.span>
    </header>
    <ul className="grid content-start gap-2 px-2 pb-2">
      <AnimatePresence initial={false}>
        {column.orders.map((order) => <motion.li key={order.orderNumber} layout layoutId={order.orderNumber}
          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 520, damping: 40 }}>
          <DraggableCard order={order} now={now} editable={editable && !finished.has(order.status)}
            saving={saving === order.orderNumber} onAdvance={onAdvance} />
        </motion.li>)}
      </AnimatePresence>
      {column.orders.length === 0 && <li className="rounded-md border border-dashed border-border px-3 py-6 text-center text-xs text-muted">
        {finished.has(status) ? `None ${orderStatusName[status].toLowerCase()} in the last 7 days` : 'No orders here'}
      </li>}
    </ul>
    {hidden > 0 && <Link href={`/admin/orders?status=${status}`} className="mx-3 mt-auto mb-3 text-xs font-semibold underline">
      {formatCount(hidden)} more in Orders
    </Link>}
  </section>;
}

function DraggableCard({ order, now, editable, saving, onAdvance }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: order.orderNumber, data: { order }, disabled: !editable || saving });
  const next = nextOrderStatus[order.status];
  return <div className={cn(isDragging && 'opacity-35')}>
    <Card order={order} now={now} saving={saving}
      handle={editable && <button type="button" ref={setNodeRef} {...listeners} {...attributes}
        aria-label={`Drag ${order.orderNumber} to another status`}
        className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded text-muted hover:bg-background hover:text-ink active:cursor-grabbing">
        <GripVertical size={16} aria-hidden="true" />
      </button>}
      action={editable && next && <Button type="button" size="sm" variant="ghost" className="-ml-2 min-h-8 px-2 text-xs" disabled={saving}
        onClick={() => onAdvance(order, next)}>
        {saving ? 'Saving…' : <>{orderStatusAction[next]}<ArrowRight size={13} aria-hidden="true" /></>}
      </Button>} />
  </div>;
}

function Card({ order, now, handle, action, saving, lifted = false }) {
  return <article aria-busy={saving || undefined}
    className={cn('admin-card border border-border bg-panel p-3 text-sm transition-shadow',
      lifted ? 'rotate-1 cursor-grabbing border-border-strong shadow-[0_14px_34px_#0c201c33]' : 'hover:border-border-strong')}>
    <div className="flex items-start gap-1.5">
      {handle}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <Link href={`/admin/orders/${encodeURIComponent(order.orderNumber)}`} className="font-mono text-xs font-semibold underline-offset-2 hover:underline">{order.orderNumber}</Link>
          <span className="font-mono text-sm font-semibold tabular-nums">{wholePaise(order.totalPaise)}</span>
        </div>
        <p className="truncate font-semibold">{order.customerName}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><Package size={12} aria-hidden="true" />{order.items} {order.items === 1 ? 'item' : 'items'}</span>
          <span>Placed {timeAgo(order.placedAt, now)}</span>
        </p>
        {!finished.has(order.status) && <p className="text-xs text-muted">In {orderStatusName[order.status].toLowerCase()} since {timeAgo(order.statusSince, now)}</p>}
      </div>
    </div>
    {action && <div className="mt-1 pl-9">{action}</div>}
  </article>;
}

const screenReaderInstructions = {
  draggable: 'To move an order, press Space or Enter, use the arrow keys to choose the next status column, then press Space or Enter to drop it. Press Escape to cancel. You can also use the button on each card.',
};

const announcements = {
  onDragStart: ({ active }) => `Picked up ${active.id}. It can move to ${targetsFrom(active.data.current.order.status).map((status) => orderStatusName[status]).join(' or ')}.`,
  onDragOver: ({ active, over }) => over ? `${active.id} is over ${orderStatusName[over.id]}.` : `${active.id} is not over a status it can move to.`,
  onDragEnd: ({ active, over }) => over ? `${active.id} dropped on ${orderStatusName[over.id]}.` : `${active.id} was not moved.`,
  onDragCancel: ({ active }) => `Moving ${active.id} was cancelled.`,
};
