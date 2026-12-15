import { useRef, useState } from 'react';
import { List, ListOrdered, Quote } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';

const formats = [
  { label: 'Bulleted list', icon: List, prefix: () => '• ' },
  { label: 'Numbered list', icon: ListOrdered, prefix: (index) => (index + 1) + '. ' },
  { label: 'Quote', icon: Quote, prefix: () => '❝ ' },
];

function ProsePreview({ content }) {
  const blocks = [];
  let previous;
  for (const line of content.split('\n')) {
    if (!line.trim()) { previous = undefined; continue; }
    const marker = /^(• |❝ |(\d+)\. )/.exec(line);
    const type = marker?.[2] ? 'numbered' : marker?.[1] === '• ' ? 'bulleted' : marker ? 'quote' : 'paragraph';
    const value = marker ? line.slice(marker[0].length) : line;
    if (previous?.type !== type) {
      previous = { type, start: Number(marker?.[2] ?? 1), lines: [] };
      blocks.push(previous);
    }
    previous.lines.push(value);
  }
  return blocks.map(({ type, lines, start }, index) => {
    if (type === 'numbered' || type === 'bulleted') {
      const ListTag = type === 'numbered' ? 'ol' : 'ul';
      return <ListTag key={index} start={type === 'numbered' ? start : undefined} className={type === 'numbered' ? 'list-decimal pl-6' : 'list-disc pl-6'}>
        {lines.map((line, at) => <li key={at}>{line}</li>)}
      </ListTag>;
    }
    const Tag = type === 'quote' ? 'blockquote' : 'p';
    return <Tag key={index} className={type === 'quote' ? 'border-l-2 border-border-strong pl-3 italic whitespace-pre-wrap' : 'whitespace-pre-wrap'}>{lines.join('\n')}</Tag>;
  });
}

export function ProjectProseEditor({ label, name, initial, value, onChange, onEdit, limit, error }) {
  const [text, setText] = useState(initial ?? '');
  const [preview, setPreview] = useState(false);
  const field = useRef(null);
  const content = value ?? text;
  const change = onChange ?? setText;

  function format(prefix) {
    const input = field.current;
    if (!input) return;
    const { selectionStart, selectionEnd } = input;
    const before = selectionStart === 0 ? 0 : content.lastIndexOf('\n', selectionStart - 1) + 1;
    const lastSelected = selectionEnd > selectionStart && content[selectionEnd - 1] === '\n' ? selectionEnd - 1 : selectionEnd;
    const after = content.indexOf('\n', lastSelected);
    const end = after === -1 ? content.length : after;
    const part = content.slice(before, end).split('\n')
      .map((line, index) => line ? prefix(index) + line.replace(/^\s*(?:•|❝|\d+\.)[ \t]+/, '') : '')
      .join('\n');
    const formatted = content.slice(0, before) + (part || prefix(0)) + content.slice(end);
    if (formatted.length > limit) return;
    change(formatted);
    onEdit?.();
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(before + (part || prefix(0)).length, before + (part || prefix(0)).length);
    });
  }

  return <div className="grid min-w-0 gap-2 rounded-md border border-border bg-panel p-3">
    <div role="group" aria-label={label + ' formatting'} className="flex flex-wrap items-center gap-1">
      {formats.map(({ label, icon: Icon, prefix }) => <Button key={label} type="button" variant="ghost" size="icon" title={label} aria-label={label} onClick={() => format(prefix)}>
        <Icon size={18} aria-hidden="true" />
      </Button>)}
      <Button type="button" className="ml-auto" variant="ghost" size="sm" aria-expanded={preview} onClick={() => setPreview(!preview)}>
        {preview ? 'Hide preview' : 'Preview'}
      </Button>
    </div>
    <Field ref={field} label={label} name={name} multiline value={content} onChange={(event) => change(event.target.value)}
      maxLength={limit} error={error} hint={`${content.length} / ${limit} characters · Blank lines start a new paragraph.`} />
    {preview && <section aria-label={label + ' preview'} className="grid gap-2 rounded-md border border-border bg-background p-3 text-sm break-words">
      {content.trim() ? <ProsePreview content={content} /> : <p className="text-muted">Add text to preview it here.</p>}
    </section>}
  </div>;
}
