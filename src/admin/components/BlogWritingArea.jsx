import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { EditorContent, Node, NodeViewWrapper, ReactNodeViewRenderer, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import DOMPurify from 'dompurify';
import { ArrowDown, ArrowUp, Heading2, ImageIcon, Link2, List, ListOrdered, Pilcrow, Quote, Table2 } from 'lucide-react';
import { BlogCardFields, blankBlock, kinds } from '@/components/BlogContent.jsx';
import { Button } from '@/components/ui/button.jsx';
import { FormAlert } from '@/components/ui/form-alert.jsx';
import { blocksFromBlogDocument, blogDocument, blogBodyPayload } from '@/lib/blog-document.js';

function BlogCard({ node, editor, extension, getPos, updateAttributes, deleteNode }) {
  const block = node.attrs.block;
  const [expanded, setExpanded] = useState(() => !block.key?.startsWith('saved-'));
  const label = kinds[block.type];

  function move(offset) {
    const position = getPos();
    if (typeof position !== 'number') return;
    const { doc, tr } = editor.state;
    const neighbor = doc.maybeChild(doc.resolve(position).index() + offset);
    if (!neighbor) return;
    editor.view.dispatch(tr.delete(position, position + node.nodeSize).insert(position + offset * neighbor.nodeSize, node));
  }

  return <NodeViewWrapper contentEditable={false} className="my-3 rounded-md border border-border bg-background p-3">
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-auto text-sm font-semibold">{label}</span>
      <Button type="button" size="icon" variant="ghost" aria-label={`Move ${label.toLowerCase()} up`} onClick={() => move(-1)}><ArrowUp size={15} aria-hidden="true" /></Button>
      <Button type="button" size="icon" variant="ghost" aria-label={`Move ${label.toLowerCase()} down`} onClick={() => move(1)}><ArrowDown size={15} aria-hidden="true" /></Button>
      <Button type="button" size="sm" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Done' : 'Edit'}</Button>
      <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${label.toLowerCase()}`} onClick={deleteNode}>Remove</Button>
    </div>
    {!expanded && <p className="text-sm text-muted">{block.caption || block.image?.alt || (block.type === 'links' ? block.links.map(({ label }) => label).filter(Boolean).join(', ') : '')}</p>}
    {expanded && <div className="mt-2 grid min-w-0 gap-2" onKeyDown={(event) => {
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
    }}>
      <BlogCardFields block={block} editable={extension.options.imageEditing}
        update={(fields) => updateAttributes({ block: { ...block, ...fields } })} />
    </div>}
  </NodeViewWrapper>;
}

const CardNode = Node.create({
  name: 'blogCard',
  group: 'block',
  atom: true,
  addOptions: () => ({ imageEditing: false }),
  addAttributes: () => ({ block: { default: null, rendered: false } }),
  renderHTML: ({ node }) => ['div', {}, node.attrs.block.caption || kinds[node.attrs.block.type]],
  addNodeView: () => ReactNodeViewRenderer(BlogCard),
});

const starter = StarterKit.configure({
  heading: { levels: [2] }, bold: false, italic: false, strike: false, underline: false, link: false,
  code: false, codeBlock: false, horizontalRule: false,
});

const tools = [
  ['Paragraph', Pilcrow, 'paragraph', (chain) => chain.setParagraph()],
  ['Heading', Heading2, 'heading', (chain) => chain.toggleHeading({ level: 2 })],
  ['Quote', Quote, 'blockquote', (chain) => chain.toggleBlockquote()],
  ['Bullet list', List, 'bulletList', (chain) => chain.toggleBulletList()],
  ['Numbered list', ListOrdered, 'orderedList', (chain) => chain.toggleOrderedList()],
];
const cards = [['links', Link2], ['image', ImageIcon], ['table', Table2]];

export function BlogWritingArea({ blocks, setBlocks, imageEditing, error }) {
  const labelId = useId();
  const synced = useRef(blocks);
  const extensions = useMemo(() => [starter, CardNode.configure({ imageEditing })], [imageEditing]);
  const editor = useEditor({
    extensions,
    content: blogDocument(blocks),
    onUpdate: ({ editor }) => {
      const next = blocksFromBlogDocument(editor.getJSON());
      synced.current = next;
      setBlocks(next);
    },
    editorProps: {
      attributes: {
        role: 'textbox', 'aria-labelledby': labelId, 'aria-multiline': 'true',
        class: 'min-h-64 min-w-0 wrap-break-word px-4 py-3 text-base leading-7 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 [&_h2]:my-3 [&_h2]:text-xl [&_h2]:font-bold [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li>p]:my-0',
      },
      transformPastedHTML: (html) => DOMPurify.sanitize(html, {
        ALLOWED_TAGS: ['p', 'div', 'br', 'h1', 'h2', 'h3', 'blockquote', 'ol', 'ul', 'li', 'td', 'th', 'tr', 'table'],
        ALLOWED_ATTR: [], ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false,
      }),
    },
  });
  const active = useEditorState({
    editor,
    selector: ({ editor }) => tools.map(([, , type]) => editor?.isActive(type) ?? false),
  });
  useEffect(() => {
    if (!editor || synced.current === blocks) return;
    editor.commands.setContent(blogDocument(blocks), { emitUpdate: false });
    synced.current = blocks;
  }, [blocks, editor]);

  function insert(type) {
    const { $from } = editor.state.selection;
    const position = $from.depth ? $from.after(1) : $from.pos;
    editor.chain().focus().insertContentAt(position, { type: 'blogCard', attrs: { block: blankBlock(type) } }).run();
  }

  return <div className="grid min-w-0 gap-2">
    <h3 id={labelId} className="text-sm font-semibold">Article body</h3>
    <div className="min-w-0 overflow-hidden rounded-md border border-border-strong bg-panel">
      <div role="group" aria-label="Article formatting" className="flex flex-wrap items-center gap-0.5 border-b border-border bg-background p-1.5 max-sm:gap-0 max-sm:p-1">
        {tools.map(([label, Icon, type, toggle], index) => <Button key={type} type="button" variant={active?.[index] ? 'secondary' : 'ghost'} size="icon"
          disabled={!editor} aria-label={label} aria-pressed={active?.[index]} title={label}
          onClick={() => toggle(editor.chain().focus()).run()}><Icon size={17} aria-hidden="true" /></Button>)}
        {cards.map(([type, Icon]) => <Button key={type} type="button" variant="ghost" size="icon"
          disabled={!editor || blogBodyPayload(blocks).length >= 100} aria-label={`Insert ${kinds[type].toLowerCase()}`} title={`Insert ${kinds[type].toLowerCase()}`}
          onClick={() => insert(type)}><Icon size={17} aria-hidden="true" /></Button>)}
      </div>
      <EditorContent editor={editor} className="min-w-0" />
    </div>
    <FormAlert>{error}</FormAlert>
  </div>;
}

