import { CollectionView } from '@/components/CollectionView.jsx';
import { PublishingControls, PublishingMessages, StatusBadge, publishingBulkActions, statuses } from '@/components/publishing.jsx';
import { Thumbnail } from '@/components/ui/item-list.jsx';
import { Link, navigate } from '@/lib/route.jsx';

const states = Object.entries(statuses).map(([value, { label }]) => ({ value, label }));
const publishingStatus = {
  key: 'status', label: 'Publishing status', all: 'All statuses', options: states, match: ({ status }, value) => status === value,
};
const statusColumn = {
  key: 'status', label: 'Status', value: ({ status }) => statuses[status].label, render: ({ status }) => <StatusBadge status={status} />,
};

export function PublishableView({ list, staff, editable, label, params, path, getName, getHref, getImage, extraColumns = [], filters = [],
  renderDetails, searchText, onDuplicate, emptyAction, archive = false, statusAfterDetails = false, canRemove = true }) {
  const columns = [
    { key: 'name', label: 'Name', required: true, value: getName, render: (record, href) => (
      <div className="flex items-center gap-3">{getImage && <Thumbnail image={getImage(record)} />}
        <Link href={href} className="max-w-80 whitespace-normal break-words font-semibold hover:underline">{getName(record)}</Link>
      </div>
    ) },
    ...(!statusAfterDetails ? [statusColumn] : []),
    ...extraColumns,
    ...(statusAfterDetails ? [statusColumn] : []),
  ];
  return <>
    <PublishingMessages list={list} loading={false} />
    <CollectionView label={label} staff={staff} path={path} params={params} rows={list.items} columns={columns} getName={getName} getHref={getHref}
      filters={[{ ...publishingStatus, options: states.filter(({ value }) => archive || value !== 'archived') }, ...filters]} searchText={searchText} busy={list.pending} error={list.loadError}
      bulkActions={editable ? publishingBulkActions(list, archive, canRemove) : undefined} emptyAction={emptyAction}
      renderCard={(record) => <>{getImage && <Thumbnail image={getImage(record)} />}<StatusBadge status={record.status} />{renderDetails?.(record)}</>}
      renderActions={editable ? (record, href) => <PublishingControls list={list} index={list.items.indexOf(record)} name={getName(record)} menuOnly archive={archive} canRemove={canRemove}
        onEdit={() => navigate(href)} onDuplicate={onDuplicate && (() => onDuplicate(record))} /> : undefined} />
  </>;
}
