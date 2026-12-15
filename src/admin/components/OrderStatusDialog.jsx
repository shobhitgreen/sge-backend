import { useRef, useState } from 'react';
import { ArrowRight, CircleCheck, CircleDot, CircleX, ClipboardCheck, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert, FormWarning } from '@/components/ui/form-alert.jsx';
import { Modal } from '@/components/ui/overlay.jsx';
import { api } from '@/lib/api';
import { updateDashboardCount } from '@/lib/admin-cache.js';

export const orderStatusName = { placed: 'Placed', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
export const orderStatusAction = { confirmed: 'Confirm order', shipped: 'Mark shipped', delivered: 'Mark delivered', cancelled: 'Cancel order' };

const markers = {
  placed: [CircleDot, 'bg-ochre-wash text-ochre-ink'],
  confirmed: [ClipboardCheck, 'bg-background text-ink'],
  shipped: [Truck, 'bg-cylinder-wash text-ink'],
  delivered: [CircleCheck, 'bg-cylinder text-white'],
  cancelled: [CircleX, 'bg-signal-wash text-signal'],
};

export function OrderStatusBadge({ status }) {
  const [Icon, tone] = markers[status];
  return <span className={`inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>
    <Icon size={14} aria-hidden="true" />{orderStatusName[status]}
  </span>;
}

export function OrderStatusDialog({ order, target, onClose, onRefresh, onDone }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [statusSaved, setStatusSaved] = useState(false);
  const [error, setError] = useState('');
  const [reasonError, setReasonError] = useState('');
  const failureMessage = useRef(null);
  const path = '/admin/orders/' + encodeURIComponent(order.orderNumber);
  const cancelling = target === 'cancelled';
  const finalStatus = cancelling || target === 'delivered';
  const statusMessage = cancelling ? 'Order cancelled. Any reserved stock was returned automatically.' : `Order marked ${orderStatusName[target].toLowerCase()}.`;
  function close() {
    if (pending) return;
    if (statusSaved) onDone(statusMessage + ' The internal note could not be confirmed.', true);
    else onClose();
  }

  async function save(event) {
    event.preventDefault();
    if (pending || (!statusSaved && finalStatus && !confirmed) || (statusSaved && !note.trim())) return;
    if (!statusSaved && cancelling && !reason.trim()) {
      setReasonError('Enter the reason the customer will see.');
      return;
    }
    setError('');
    setReasonError('');
    setPending(true);
    let updated = statusSaved;
    try {
      if (!updated) {
        await api(path + '/status', { method: 'PUT', body: { status: target, ...(cancelling && { reason: reason.trim() }) } });
        updated = true;
        setStatusSaved(true);
        if (order.status === 'placed') updateDashboardCount('placedOrders', -1);
      }
      if (note.trim()) await api(path + '/notes', { method: 'POST', body: { text: note.trim() } });
      onDone(statusMessage);
    } catch (failure) {
      if (updated) {
        onRefresh();
        setError(failure.message);
        requestAnimationFrame(() => failureMessage.current?.focus());
      } else if (failure.status === 409) {
        onRefresh();
        onStatusSaved?.();
        onDone(failure.message, true);
      } else {
        setReasonError(failure.fields?.reason ?? '');
        setError(failure.fields?.reason ? '' : failure.message);
      }
    } finally {
      setPending(false);
    }
  }

  return <Modal title={`${orderStatusAction[target]} · ${order.orderNumber}`} onClose={close}>
    <form onSubmit={save} className="grid gap-4 p-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2" aria-label="Fulfillment change">
        {!statusSaved && <><OrderStatusBadge status={order.status} /><ArrowRight size={16} className="text-muted" aria-hidden="true" /></>}
        <OrderStatusBadge status={target} />
        {statusSaved && <span className="text-sm text-muted">Status saved</span>}
      </div>
      {!statusSaved && cancelling && <>
        <FormWarning>The customer will see the reason below. Any stock reserved for this order is returned automatically.</FormWarning>
        <Field label="Cancellation reason" value={reason} onChange={(event) => { setReason(event.target.value); setReasonError(''); }}
          multiline maxLength={500} required disabled={pending} error={reasonError} />
      </>}
      <Field label="Internal note (optional)" value={note} onChange={(event) => setNote(event.target.value)}
        multiline maxLength={2000} disabled={pending} hint="Visible to staff only." />
      {!statusSaved && finalStatus && <label className="flex items-start gap-2 text-sm">
        <input className="mt-0.5 size-4 accent-cylinder" type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} required />
        {cancelling ? 'I confirm this order should be cancelled.' : 'I confirm the customer received this order.'}
      </label>}
      {error && <div ref={failureMessage} tabIndex={-1}>
        <FormAlert>{statusSaved ? `The status was saved. The internal note could not be confirmed. ${error} Check the order notes before retrying to avoid a duplicate.` : error}</FormAlert>
      </div>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={close} disabled={pending}>{statusSaved ? 'Close' : 'Keep current status'}</Button>
        <Button type="submit" variant={cancelling && !statusSaved ? 'danger' : 'primary'}
          className={cancelling && !statusSaved ? 'border border-signal bg-signal-wash' : undefined}
          disabled={pending || (!statusSaved && finalStatus && !confirmed) || (statusSaved && !note.trim())}>
          {pending ? 'Saving…' : statusSaved ? 'Retry note' : orderStatusAction[target]}
        </Button>
      </div>
    </form>
  </Modal>;
}
