import { Fragment, ReactNode } from 'react';

/**
 * Renders the plain-text parts of an AI reply: headings (#, ##, ###),
 * bullet and numbered lists, **bold**, *italic* and `inline code`.
 * Code blocks are handled by the assistant panel itself.
 *
 * Everything becomes React elements, never HTML strings, so a reply can't
 * inject markup into the page.
 */

/** **bold**, *italic*, `code` inside one line. */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const key = `${keyBase}-${n++}`;
    if (tok.startsWith('`')) {
      out.push(
        <code key={key} className="rounded bg-raised px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith('**')) {
      out.push(
        <strong key={key} className="font-semibold">
          {tok.slice(2, -2)}
        </strong>
      );
    } else {
      out.push(<em key={key}>{tok.slice(1, -1)}</em>);
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { type: 'heading'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'p'; lines: string[] };

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const push = (b: Block) => blocks.push(b);
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const prev = blocks[blocks.length - 1];
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/);
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!line.trim()) {
      if (prev && prev.type === 'p') push({ type: 'p', lines: [] });
      continue;
    }
    if (heading) push({ type: 'heading', text: heading[1] });
    else if (bullet) prev && prev.type === 'ul' ? prev.items.push(bullet[1]) : push({ type: 'ul', items: [bullet[1]] });
    else if (numbered) prev && prev.type === 'ol' ? prev.items.push(numbered[1]) : push({ type: 'ol', items: [numbered[1]] });
    else if (prev && prev.type === 'p') prev.lines.push(line);
    else push({ type: 'p', lines: [line] });
  }
  return blocks.filter((b) => b.type !== 'p' || b.lines.length > 0);
}

export default function RichText({ text }: { text: string }) {
  return (
    <>
      {toBlocks(text).map((b, i) => {
        const k = `b${i}`;
        if (b.type === 'heading') {
          return (
            <p key={k} className="font-semibold text-text">
              {inline(b.text, k)}
            </p>
          );
        }
        if (b.type === 'ul' || b.type === 'ol') {
          const List = b.type === 'ul' ? 'ul' : 'ol';
          return (
            <List key={k} className={`${b.type === 'ul' ? 'list-disc' : 'list-decimal'} space-y-1 pl-5 leading-relaxed`}>
              {b.items.map((item, j) => (
                <li key={j} className="break-words">
                  {inline(item, `${k}-${j}`)}
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={k} className="break-words leading-relaxed">
            {b.lines.map((ln, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(ln, `${k}-${j}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}
