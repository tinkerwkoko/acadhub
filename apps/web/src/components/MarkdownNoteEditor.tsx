import { Fragment, useRef, useState, type ReactNode } from 'react';
import {
  Bold,
  CheckSquare,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Pencil
} from 'lucide-react';

export interface MarkdownNoteEditorProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  id?: string;
  maxLength?: number;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Safely parses inline Markdown (**bold**, *italic*, `code`, [label](https://...))
 * into React nodes without ever using dangerouslySetInnerHTML.
 */
export function renderSafeMarkdownInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    keyCounter += 1;
    if (match[2] && match[3] && isSafeHttpUrl(match[3])) {
      nodes.push(
        <a
          key={`lnk-${keyCounter}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-wine underline underline-offset-2 hover:text-wineHover break-all"
        >
          {match[2]}
        </a>
      );
    } else if (match[4]) {
      nodes.push(
        <strong key={`b-${keyCounter}`} className="font-semibold text-ink">
          {match[4]}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <em key={`i-${keyCounter}`} className="italic">
          {match[5]}
        </em>
      );
    } else if (match[6]) {
      nodes.push(
        <code
          key={`c-${keyCounter}`}
          className="px-1 py-0.5 rounded bg-oat text-[11px] font-mono text-ink"
        >
          {match[6]}
        </code>
      );
    } else {
      nodes.push(match[0]);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function MarkdownNotePreview({
  content,
  className = ''
}: {
  content: string;
  className?: string;
}) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const headingText = headingMatch[2]!;
      const cls =
        level === 1
          ? 'font-serif text-base font-semibold text-ink mt-2 first:mt-0'
          : level === 2
            ? 'font-serif text-sm font-semibold text-ink mt-2 first:mt-0'
            : 'text-xs font-bold uppercase tracking-wide text-ink mt-2 first:mt-0';
      blocks.push(
        <p key={`h-${idx}`} className={cls}>
          {renderSafeMarkdownInline(headingText)}
        </p>
      );
      idx += 1;
      continue;
    }

    // Checklist items (- [ ] or - [x])
    if (/^[-*]\s+\[(?: |x|X)\]\s+/.test(trimmed)) {
      const items: Array<{ checked: boolean; text: string; key: number }> = [];
      while (idx < lines.length && /^[-*]\s+\[(?: |x|X)\]\s+/.test((lines[idx] ?? '').trim())) {
        const m = /^[-*]\s+\[( |x|X)\]\s+(.+)$/.exec((lines[idx] ?? '').trim());
        if (m) {
          items.push({ checked: m[1]!.toLowerCase() === 'x', text: m[2]!, key: idx });
        }
        idx += 1;
      }
      blocks.push(
        <ul key={`chk-${items[0]?.key ?? idx}`} className="space-y-1">
          {items.map((item) => (
            <li key={item.key} className="flex items-start gap-2 text-xs text-slateWarm">
              <span
                aria-hidden="true"
                className={`mt-0.5 inline-flex w-3.5 h-3.5 rounded border items-center justify-center shrink-0 text-[10px] ${
                  item.checked
                    ? 'bg-wine border-wine text-white'
                    : 'border-stoneWarm/40 bg-white text-transparent'
                }`}
              >
                ✓
              </span>
              <span className={item.checked ? 'line-through text-stoneWarm' : 'text-ink'}>
                {renderSafeMarkdownInline(item.text)}
              </span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Bulleted list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: Array<{ text: string; key: number }> = [];
      while (
        idx < lines.length &&
        /^[-*]\s+/.test((lines[idx] ?? '').trim()) &&
        !/^[-*]\s+\[(?: |x|X)\]\s+/.test((lines[idx] ?? '').trim())
      ) {
        items.push({ text: (lines[idx] ?? '').trim().replace(/^[-*]\s+/, ''), key: idx });
        idx += 1;
      }
      blocks.push(
        <ul key={`ul-${items[0]?.key ?? idx}`} className="list-disc pl-5 space-y-0.5 text-xs text-slateWarm">
          {items.map((item) => (
            <li key={item.key}>{renderSafeMarkdownInline(item.text)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: Array<{ text: string; key: number }> = [];
      while (idx < lines.length && /^\d+\.\s+/.test((lines[idx] ?? '').trim())) {
        items.push({ text: (lines[idx] ?? '').trim().replace(/^\d+\.\s+/, ''), key: idx });
        idx += 1;
      }
      blocks.push(
        <ol key={`ol-${items[0]?.key ?? idx}`} className="list-decimal pl-5 space-y-0.5 text-xs text-slateWarm">
          {items.map((item) => (
            <li key={item.key}>{renderSafeMarkdownInline(item.text)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Standard paragraph (collapse consecutive non-blank plain lines)
    const paraLines: string[] = [];
    while (
      idx < lines.length &&
      (lines[idx] ?? '').trim() !== '' &&
      !/^(#{1,3}\s+|[-*]\s+|\d+\.\s+)/.test((lines[idx] ?? '').trim())
    ) {
      paraLines.push(lines[idx] ?? '');
      idx += 1;
    }
    blocks.push(
      <p key={`p-${idx}`} className="text-xs text-slateWarm leading-relaxed break-words">
        {paraLines.map((pl, pIdx) => (
          <Fragment key={pIdx}>
            {pIdx > 0 ? <br /> : null}
            {renderSafeMarkdownInline(pl)}
          </Fragment>
        ))}
      </p>
    );
  }

  if (blocks.length === 0) {
    return <p className="text-xs italic text-stoneWarm">Nothing to preview yet.</p>;
  }

  return <div className={`space-y-2 ${className}`}>{blocks}</div>;
}

export function MarkdownNoteEditor({
  value,
  onChange,
  placeholder = 'Write your private study notes using headings, bullets, checklists, or links...',
  rows = 5,
  disabled = false,
  id,
  maxLength = 20000
}: MarkdownNoteEditorProps) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const applyWrap = (prefix: string, suffix = '', fallbackText = 'text') => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value ? '\n' : ''}${prefix}${fallbackText}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const next = `${value.slice(0, start)}${prefix}${selected}${suffix}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const applyLinePrefix = (prefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChange(`${value}${value ? '\n' : ''}${prefix}${fallbackText}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallbackText;
    const prefixNewline = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const formatted = selected
      .split('\n')
      .map((line) => `${prefix}${line}`)
      .join('\n');
    const next = `${value.slice(0, start)}${prefixNewline}${formatted}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
    });
  };

  return (
    <div className="rounded-xl border border-stoneWarm/25 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-body/80 border-b border-stoneWarm/15">
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Note formatting toolbar">
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyLinePrefix('## ', 'Section heading')}
            title="Heading"
            aria-label="Insert heading"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyWrap('**', '**', 'bold text')}
            title="Bold"
            aria-label="Bold"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyWrap('*', '*', 'italic text')}
            title="Italic"
            aria-label="Italic"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyLinePrefix('- ', 'Key point')}
            title="Bulleted list"
            aria-label="Bulleted list"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyLinePrefix('1. ', 'Step one')}
            title="Numbered list"
            aria-label="Numbered list"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyLinePrefix('- [ ] ', 'Revision task')}
            title="Checklist"
            aria-label="Checklist"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={disabled || mode === 'preview'}
            onClick={() => applyWrap('[', '](https://example.com)', 'Reference link')}
            title="Insert link"
            aria-label="Insert link"
            className="p-1.5 rounded-lg text-slateWarm hover:text-ink hover:bg-oatSoft disabled:opacity-40 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="inline-flex bg-oat p-0.5 rounded-full text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setMode('write')}
            className={`px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 cursor-pointer ${
              mode === 'write' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            <Pencil className="w-3 h-3" />
            Write
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 cursor-pointer ${
              mode === 'preview' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            <Eye className="w-3 h-3" />
            Preview
          </button>
        </div>
      </div>

      {mode === 'write' ? (
        <textarea
          ref={textareaRef}
          id={id}
          rows={rows}
          value={value}
          disabled={disabled}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full px-3 py-2.5 text-xs text-ink bg-white focus:outline-none resize-y leading-relaxed"
        />
      ) : (
        <div className="px-3.5 py-3 min-h-[112px] bg-white">
          <MarkdownNotePreview content={value} />
        </div>
      )}

      <div className="px-3 py-1 bg-body/50 border-t border-stoneWarm/10 flex items-center justify-between text-[10px] text-stoneWarm">
        <span>Private to your account · Markdown supported</span>
        <span>
          {value.length.toLocaleString()} / {maxLength.toLocaleString()}
        </span>
      </div>
    </div>
  );
}
