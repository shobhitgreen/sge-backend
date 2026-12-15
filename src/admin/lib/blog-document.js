const paragraphs = (text = '') => ({
  type: 'paragraph',
  content: text.split(/\r\n|\r|\n/).flatMap((line, index) => [
    ...(index ? [{ type: 'hardBreak' }] : []),
    ...(line ? [{ type: 'text', text: line }] : []),
  ]),
});

export function blogDocument(blocks) {
  return {
    type: 'doc',
    content: blocks.length ? blocks.map((block) => {
      switch (block.type) {
        case 'heading': return { ...paragraphs(block.text), type: 'heading', attrs: { level: 2 } };
        case 'quote': return { type: 'blockquote', content: [paragraphs(block.text)] };
        case 'list': return {
          type: block.ordered ? 'orderedList' : 'bulletList',
          content: (block.items.length ? block.items : ['']).map((text) => ({ type: 'listItem', content: [paragraphs(text)] })),
        };
        case 'links':
        case 'image':
        case 'table': return { type: 'blogCard', attrs: { block } };
        default: return paragraphs(block.text);
      }
    }) : [paragraphs()],
  };
}

function textOf(node) {
  if (node.type === 'hardBreak') return '\n';
  return node.text ?? (node.content ?? []).map(textOf).join('');
}

function listItems(list) {
  return (list.content ?? []).flatMap(({ content = [] }) => {
    const lines = content.filter(({ type }) => type === 'paragraph').map(textOf);
    const nested = content.filter(({ type }) => type === 'bulletList' || type === 'orderedList');
    return [lines.join('\n'), ...nested.flatMap(listItems)];
  });
}

export function blocksFromBlogDocument({ content = [] }) {
  return content.flatMap((node, index) => {
    const key = 'writing-' + index;
    switch (node.type) {
      case 'heading': return { key, type: 'heading', text: textOf(node) };
      case 'blockquote': return { key, type: 'quote', text: (node.content ?? []).map(textOf).join('\n') };
      case 'bulletList':
      case 'orderedList': return { key, type: 'list', ordered: node.type === 'orderedList', items: listItems(node) };
      case 'blogCard': return node.attrs?.block ? [node.attrs.block] : [];
      default: return { key, type: 'paragraph', text: textOf(node) };
    }
  });
}

export function blogBodyPayload(blocks) {
  return blocks.filter((block) => block.type !== 'paragraph' || block.text.trim())
    .map(({ key, image, ...block }) => block);
}

