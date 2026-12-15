import { ImagePicker } from '@/components/images/ImagePicker.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';

export const kinds = {
  paragraph: 'Paragraph', heading: 'Heading', quote: 'Quote', list: 'List', links: 'Links', image: 'Inline image', table: 'Table',
};

export const blankBlock = (type) => ({ type, key: crypto.randomUUID(), text: '', caption: '', items: [''], links: [{ label: '', href: '' }], columns: [''], rows: [['']], ordered: false });

export function BlogCardFields({ block, update, editable }) {
  if (block.type === 'image') return <>
    <ImagePicker label="Inline image" value={block.image ?? null} editable={editable} onChange={(image) => update({ image, imageId: image?.id })} />
    <Field label="Caption" value={block.caption} maxLength={400} onChange={(event) => update({ caption: event.target.value })} />
  </>;
  if (block.type === 'links') {
    const edit = (index, change) => update({ links: block.links.map((link, at) => at === index ? { ...link, ...change } : link) });
    return <>
      {block.links.map((link, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Field label={`Link ${index + 1} text`} value={link.label} onChange={(event) => edit(index, { label: event.target.value })} />
        <Field label={`Link ${index + 1} address`} value={link.href} onChange={(event) => edit(index, { href: event.target.value })} />
        <Button type="button" variant="ghost" size="sm" onClick={() => update({ links: block.links.filter((_, at) => at !== index) })}>Remove link</Button>
      </div>)}
      <Button type="button" size="sm" className="justify-self-start" disabled={block.links.length >= 50}
        onClick={() => update({ links: [...block.links, { label: '', href: '' }] })}>Add link</Button>
    </>;
  }
  if (block.type === 'table') return <TableFields block={block} update={update} />;
  return null;
}

function TableFields({ block: { caption, columns, rows }, update }) {
  const replace = (values, index, value) => values.map((old, at) => at === index ? value : old);
  const omit = (values, index) => values.filter((_, at) => at !== index);
  return <>
    <Field label="Table caption" value={caption} onChange={(event) => update({ caption: event.target.value })} />
    <div className="overflow-x-auto">
      <table className="text-left">
        <thead><tr>{columns.map((column, index) => <th key={index} className="min-w-36 p-1">
          <Field label={`Heading ${index + 1}`} value={column} maxLength={200}
            onChange={(event) => update({ columns: replace(columns, index, event.target.value) })} />
          <Button type="button" variant="ghost" size="sm" disabled={columns.length === 1}
            onClick={() => update({ columns: omit(columns, index), rows: rows.map((row) => omit(row, index)) })}>Remove column</Button>
        </th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          {row.map((cell, column) => <td key={column} className="p-1">
            <Field label={`Row ${index + 1}, column ${column + 1}`} value={cell} multiline maxLength={700}
              onChange={(event) => update({ rows: replace(rows, index, replace(row, column, event.target.value)) })} />
          </td>)}
          <td><Button type="button" variant="ghost" size="sm" onClick={() => update({ rows: omit(rows, index) })}>Remove row</Button></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="flex gap-2">
      <Button type="button" size="sm" disabled={rows.length >= 80}
        onClick={() => update({ rows: [...rows, columns.map(() => '')] })}>Add row</Button>
      <Button type="button" size="sm" disabled={columns.length >= 10}
        onClick={() => update({ columns: [...columns, ''], rows: rows.map((row) => [...row, '']) })}>Add column</Button>
    </div>
  </>;
}

function previewHref(value) {
  if (typeof value !== 'string' || /[\s\\\u0000-\u001f]/u.test(value)) return undefined;
  if (value.startsWith('/')) return value.startsWith('//') ? undefined : value;
  return URL.canParse(value) && ['http:', 'https:'].includes(new URL(value).protocol) ? value : undefined;
}

export function PostBody({ blocks }) {
  return <div className="my-3 grid gap-3">{blocks?.map((block, index) => {
    switch (block.type) {
      case 'heading': return <h3 key={index} className="mt-3 text-lg font-bold">{block.text}</h3>;
      case 'quote': return <blockquote key={index} className="whitespace-pre-wrap border-l-2 border-border-strong pl-3">{block.text}</blockquote>;
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul';
        return <List key={index} className={block.ordered ? 'list-decimal pl-5' : 'list-disc pl-5'}>
          {block.items.map((item, at) => <li key={at}>{item}</li>)}
        </List>;
      }
      case 'links': return <ul key={index} className="list-disc pl-5">
        {block.links.map(({ label, href }, at) => <li key={at}>{previewHref(href) ? <a href={previewHref(href)} target="_blank" rel="noreferrer" className="underline">{label}</a> : label}</li>)}
      </ul>;
      case 'image': return block.image && <figure key={index}>
        <img src={block.image.sizes.medium.url} alt={block.image.alt} className="max-h-64 rounded object-contain" />
        {block.caption && <figcaption>{block.caption}</figcaption>}
      </figure>;
      case 'table': return <div key={index} className="overflow-x-auto"><table className="border border-border text-left">
        {block.caption && <caption>{block.caption}</caption>}
        <thead><tr>{block.columns.map((cell, at) => <th key={at} className="border border-border p-2">{cell}</th>)}</tr></thead>
        <tbody>{block.rows.map((row, at) => <tr key={at}>{row.map((cell, column) => <td key={column} className="border border-border p-2">{cell}</td>)}</tr>)}</tbody>
      </table></div>;
      default: return <p key={index} className="whitespace-pre-wrap">{block.text}</p>;
    }
  })}</div>;
}
