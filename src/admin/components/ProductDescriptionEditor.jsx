import { useId, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import DOMPurify from 'dompurify';
import { Bold, Heading2, Heading3, ImageIcon, Italic, Link2, List, ListOrdered, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Field } from '@/components/ui/field.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { useLibraryDialog } from '@/components/images/ImagePicker.jsx';

const allowed = ['p', 'br', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'a',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td'];
const LibraryImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), imageId: {
      default: null,
      parseHTML: (element) => element.getAttribute('data-image-id'),
      renderHTML: ({ imageId }) => imageId ? { 'data-image-id': imageId } : {},
    } };
  },
});
const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] }, blockquote: false, code: false, codeBlock: false,
    horizontalRule: false, strike: false, underline: false, link: { openOnClick: false, autolink: false, linkOnPaste: false },
  }),
  LibraryImage,
  TableKit,
];

const tools = [
  ['Heading 2', Heading2, 'heading', { level: 2 }, (chain) => chain.toggleHeading({ level: 2 })],
  ['Heading 3', Heading3, 'heading', { level: 3 }, (chain) => chain.toggleHeading({ level: 3 })],
  ['Bold', Bold, 'bold', {}, (chain) => chain.toggleBold()],
  ['Italic', Italic, 'italic', {}, (chain) => chain.toggleItalic()],
  ['Bullet list', List, 'bulletList', {}, (chain) => chain.toggleBulletList()],
  ['Numbered list', ListOrdered, 'orderedList', {}, (chain) => chain.toggleOrderedList()],
];

function legacyContent(text) {
  return { type: 'doc', content: (text ?? '').split(/\r?\n\s*\r?\n/).map((paragraph) => ({
    type: 'paragraph',
    content: paragraph.split(/\r?\n/).flatMap((line, index) => [
      ...(index ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line }] : []),
    ]),
  })) };
}

export function ProductDescriptionEditor({ initial, error, onChange, imagesEditable }) {
  const id = useId();
  const [link, setLink] = useState(null);
  const [issue, setIssue] = useState('');
  const [tableTools, setTableTools] = useState(false);
  const editor = useEditor({
    extensions,
    content: initial?.descriptionHtml ? DOMPurify.sanitize(initial.descriptionHtml, {
      ALLOWED_TAGS: [...allowed, 'img'], ALLOWED_ATTR: ['href', 'src', 'alt', 'data-image-id', 'start', 'colspan', 'rowspan'], ALLOW_DATA_ATTR: false,
    }) : legacyContent(initial?.description),
    onUpdate: ({ editor }) => onChange({ description: editor.getText({ blockSeparator: '\n\n' }), descriptionHtml: editor.getHTML() }),
    editorProps: {
      attributes: { 'aria-labelledby': id, role: 'textbox', 'aria-multiline': 'true',
        class: 'min-h-40 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-cylinder [&_a]:underline [&_h2]:my-3 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:my-2 [&_h3]:text-lg [&_h3]:font-bold [&_img]:max-h-64 [&_li_p]:my-0 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:my-2 [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-6' },
      transformPastedHTML: (html) => DOMPurify.sanitize(html, {
        ALLOWED_TAGS: allowed, ALLOWED_ATTR: ['href', 'start', 'colspan', 'rowspan'], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
      }),
    },
  });
  const state = useEditorState({ editor, selector: ({ editor }) => tools.map(([, , type, attrs]) => editor?.isActive(type, attrs) ?? false) });
  const library = useLibraryDialog({ label: 'Insert description image', editable: imagesEditable, onSelect: (image) => {
    if (!image.alt?.trim()) { setIssue('Add alt text to the image in the library before inserting it.'); return; }
    setIssue('');
    editor.chain().focus().setImage({ src: image.sizes.medium.url, alt: image.alt, imageId: image.id }).run();
  } });
  if (!editor) return null;
  function saveLink() {
    const value = link.trim();
    if (value && !/^(?:https?:\/\/|mailto:|\/(?!\/))[^\s]+$/i.test(value)) {
      setIssue('Enter a complete website address, mailto link, or a path beginning with /.');
      return;
    }
    const chain = editor.chain().focus().extendMarkRange('link');
    (value ? chain.setLink({ href: value }) : chain.unsetLink()).run();
    setLink(null); setIssue('');
  }
  return <div className="grid min-w-0 gap-1.5">
    <label id={id} className="text-sm font-semibold">Full description</label>
    <div className="rounded-md border border-border-strong bg-panel">
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-background p-1.5" role="group" aria-label="Description formatting">
        {tools.map(([name, Icon, , , command], index) => <Button key={name} type="button" variant={state?.[index] ? 'secondary' : 'ghost'} size="icon"
          title={name} aria-label={name} aria-pressed={state?.[index]} onClick={() => command(editor.chain().focus()).run()}><Icon size={17} aria-hidden="true" /></Button>)}
        <Button type="button" size="icon" variant="ghost" aria-label="Link" title="Link" onClick={() => setLink(editor.getAttributes('link').href ?? '')}><Link2 size={17} aria-hidden="true" /></Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Image" title="Image" onClick={library.show}><ImageIcon size={17} aria-hidden="true" /></Button>
        <Button type="button" size="icon" variant="ghost" aria-label="Table" title="Table" aria-expanded={tableTools} onClick={() => {
          if (!editor.isActive('table')) editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
          setTableTools(!tableTools);
        }}><Table2 size={17} aria-hidden="true" /></Button>
      </div>
      {tableTools && <div className="flex flex-wrap gap-1 border-b border-border p-2">
        {[['Add row', 'addRowAfter'], ['Add column', 'addColumnAfter'], ['Remove row', 'deleteRow'], ['Remove column', 'deleteColumn'], ['Remove table', 'deleteTable']].map(([label, command]) =>
          <Button key={command} type="button" size="sm" variant="ghost" onClick={() => editor.chain().focus()[command]().run()}>{label}</Button>)}
      </div>}
      {link !== null && <div className="flex flex-wrap items-end gap-2 border-b border-border p-2">
        <Field label="Link address" value={link} onChange={(event) => setLink(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter') { event.preventDefault(); saveLink(); }
        }} />
        <Button type="button" size="sm" onClick={saveLink}>Apply link</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => { setLink(null); setIssue(''); }}>Close</Button>
      </div>}
      <EditorContent editor={editor} className="max-w-full overflow-x-auto" />
      {library.element}
    </div>
    <FormAlert>{error || issue}</FormAlert>
  </div>;
}
