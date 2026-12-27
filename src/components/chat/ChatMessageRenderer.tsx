import React, { useState } from 'react';
import { Copy, Check, Terminal, CheckSquare, Square } from 'lucide-react';
import { inlineMarkdownToHTML } from '@/components/notion/editor/serialization';
import { cleanAiResponseToReadableNotes } from '@/utils/notesFormatter';
import { Citation } from './Citation';
import type { CitationData } from '@/types/resource';

export interface ChatMessageRendererProps {
  content: string;
  isUser?: boolean;
  citations?: CitationData[];
  onOpenCitation?: (citation: CitationData) => void;
  variant?: 'default' | 'compact';
}

interface ListItemNode {
  number?: number;
  title?: string;
  text: string;
  indent: number;
  checked?: boolean;
}

type TableAlign = 'left' | 'center' | 'right';

interface ParsedBlock {
  type:
    | 'h1'
    | 'h2'
    | 'h3'
    | 'h4'
    | 'hr'
    | 'math'
    | 'numbered-list'
    | 'bullet-list'
    | 'task-list'
    | 'code'
    | 'quote'
    | 'table'
    | 'paragraph';
  content?: string;
  items?: ListItemNode[];
  language?: string;
  tableData?: { headers: string[]; rows: string[][]; alignments: TableAlign[] };
}

/**
 * Formats common LaTeX display math tokens cleanly without requiring a heavy math runtime.
 */
function formatDisplayMath(expr: string): string {
  return expr
    .trim()
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\(?:times|cdot)/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\pm/g, '±')
    .replace(/\\leq?/g, '≤')
    .replace(/\\geq?/g, '≥')
    .replace(/\\neq/g, '≠')
    .replace(/\\approx/g, '≈')
    .replace(/\\equiv/g, '≡')
    .replace(/\\infty/g, '∞')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\rightarrow|\\to/g, '→')
    .replace(/\\Leftarrow/g, '⇐')
    .replace(/\\leftarrow/g, '←')
    .replace(/\\sum/g, '∑')
    .replace(/\\prod/g, '∏')
    .replace(/\\int/g, '∫')
    .replace(/\\partial/g, '∂')
    .replace(/\\nabla/g, '∇')
    .replace(/\\forall/g, '∀')
    .replace(/\\exists/g, '∃')
    .replace(/\\in/g, '∈')
    .replace(/\\notin/g, '∉')
    .replace(/\\subseteq/g, '⊆')
    .replace(/\\subset/g, '⊂')
    .replace(/\\cup/g, '∪')
    .replace(/\\cap/g, '∩')
    .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) / ($2)')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\delta/g, 'δ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\epsilon|\\varepsilon/g, 'ε')
    .replace(/\\theta/g, 'θ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\mu/g, 'μ')
    .replace(/\\pi/g, 'π')
    .replace(/\\rho/g, 'ρ')
    .replace(/\\sigma/g, 'σ')
    .replace(/\\Sigma/g, 'Σ')
    .replace(/\\tau/g, 'τ')
    .replace(/\\phi|\\varphi/g, 'φ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\log/g, 'log')
    .replace(/\\ln/g, 'ln')
    .replace(/\\sin/g, 'sin')
    .replace(/\\cos/g, 'cos')
    .replace(/\\tan/g, 'tan')
    .replace(/\\left|\\right/g, '');
}

/**
 * Splits a Markdown table row while preserving pipes inside backticks or escaped pipes.
 */
function splitTableRow(row: string): string[] {
  let trimmed = row.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  let inCode = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparatorRow(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length >= 1 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function parseTableAlignments(separatorLine: string): TableAlign[] {
  return splitTableRow(separatorLine).map((cell) => {
    const c = cell.trim();
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function getLeadingSpaces(rawLine: string): number {
  const expanded = rawLine.replace(/\t/g, '  ');
  const match = expanded.match(/^(\s*)/);
  return match ? match[1].length : 0;
}

function splitBoldLeadIn(text: string): { title?: string; rest: string } {
  const match = text.match(/^\*\*([^*\n]+?)\*\*([:\u2014\u2013\-]*)\s*(.*)$/);
  if (!match) return { rest: text };
  const sep = match[2];
  // Treat leading **Bold** as a structured lead-in only when followed by ':', '-', em/en-dash, or more text on the line
  if (sep || match[3]) {
    return { title: match[1].trim(), rest: match[3] || '' };
  }
  return { rest: text };
}

/**
 * Renders inline text while converting citation markers [1], [2], [EVIDENCE_n]
 * into interactive, clickable source-evidence buttons.
 */
function renderContentWithCitations(
  rawText: string,
  citations?: CitationData[],
  onOpenCitation?: (cit: CitationData) => void
): React.ReactNode {
  if (!rawText) return null;
  if (!citations || citations.length === 0) {
    return <span dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(rawText) }} />;
  }

  const regex = /(\[(?:EVIDENCE_\d+|\d+|chk_[a-zA-Z0-9_\-]+)\])/g;
  const parts = rawText.split(regex);
  if (parts.length <= 1) {
    return <span dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(rawText) }} />;
  }

  return (
    <>
      {parts.map((part, pIdx) => {
        const match = part.match(/^\[(EVIDENCE_(\d+)|\d+|chk_[a-zA-Z0-9_\-]+)\]$/);
        if (match) {
          const token = match[1];
          let matchedCit: CitationData | undefined;

          const numMatch = token.match(/^(?:EVIDENCE_)?(\d+)$/);
          if (numMatch) {
            const num = parseInt(numMatch[1], 10);
            matchedCit =
              citations.find((c) => c.citation_number === num) ||
              citations.find((c) => c.citation_id?.toLowerCase().includes(`evidence_${num}`)) ||
              citations[num - 1];
          } else {
            matchedCit = citations.find((c) => c.chunk_id === token || c.citation_id === token);
          }

          if (matchedCit) {
            return (
              <Citation
                key={`inline-cit-${pIdx}`}
                citation={matchedCit}
                inline={true}
                directOpen={true}
                onOpenSource={onOpenCitation}
              />
            );
          }
        }

        return (
          <span
            key={`inline-txt-${pIdx}`}
            dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(part) }}
          />
        );
      })}
    </>
  );
}

/**
 * Checks whether a line starts a new block structure (used to terminate paragraphs cleanly).
 */
function isBlockStarter(rawLine: string, nextRawLine?: string): boolean {
  const line = rawLine.trim();
  if (!line) return true;
  if (/^#{1,4}\s+/.test(line)) return true;
  if (/^```/.test(line)) return true;
  if (/^\$\$/.test(line)) return true;
  if (/^>/.test(line)) return true;
  if (/^(?:[-*_]\s*){3,}$/.test(line)) return true;
  if (/^\d+\.\s+/.test(line)) return true;
  if (/^[-*+•]\s+/.test(line)) return true;
  if (line.includes('|') && nextRawLine && isTableSeparatorRow(nextRawLine)) return true;
  return false;
}

/**
 * Parses markdown blocks from raw AI response text.
 * Automatically unwraps leaked JSON study/wrapper payloads into readable Markdown first.
 */
function parseMarkdownBlocks(text: string): ParsedBlock[] {
  if (!text || typeof text !== 'string') return [];

  // 1. Strip hidden workspace action blocks that must never be displayed
  let cleaned = text
    .replace(/```(?:json:action|action|json)?\s*\{[\s\S]*?"actions"[\s\S]*?\}\s*```/gi, '')
    .trim();
  cleaned = cleaned
    .replace(/\{[\s\S]*?"actions"\s*:\s*\[[\s\S]*?\][\s\S]*?\}/gi, '')
    .trim();

  // 2. Automatically unwrap accidental raw JSON notes/study/wrapper payloads into prose Markdown
  cleaned = cleanAiResponseToReadableNotes(cleaned);

  const lines = cleaned.replace(/\r\n/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      i++;
      continue;
    }

    // 1. Fenced Code Block: ```lang ... ``` (handles unclosed fences gracefully)
    if (line.startsWith('```')) {
      const match = line.match(/^```([a-zA-Z0-9_+#.-]+)?/);
      const language = match?.[1] || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      blocks.push({
        type: 'code',
        language,
        content: codeLines.join('\n'),
      });
      continue;
    }

    // 2. Display Math Block: $$ ... $$ (single-line or multi-line)
    if (line.startsWith('$$')) {
      const singleLineMatch = line.match(/^\$\$([\s\S]+?)\$\$$/);
      if (singleLineMatch) {
        blocks.push({ type: 'math', content: singleLineMatch[1].trim() });
        i++;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = line.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        const lastPart = lines[i].trim().replace(/\$\$$/, '').trim();
        if (lastPart) mathLines.push(lastPart);
        i++;
      }
      blocks.push({ type: 'math', content: mathLines.join('\n').trim() });
      continue;
    }

    // 3. Horizontal Rule
    if (/^(?:[-*_]\s*){3,}$/.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // 4. Headings (# through ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const type = level === 1 ? 'h1' : level === 2 ? 'h2' : level === 3 ? 'h3' : 'h4';
      blocks.push({ type, content: headingMatch[2].trim() });
      i++;
      continue;
    }

    // 5. Blockquote / Callout (multi-line)
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({
        type: 'quote',
        content: quoteLines.join('\n').trim(),
      });
      continue;
    }

    // 6. GFM Tables (works with or without outer pipes)
    if (line.includes('|') && i + 1 < lines.length && isTableSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({
        type: 'table',
        tableData: { headers, rows, alignments },
      });
      continue;
    }

    // 7. Task List (- [x] / - [ ])
    if (/^[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const items: ListItemNode[] = [];
      while (i < lines.length && /^[-*+]\s+\[[ xX]\]\s+/.test(lines[i].trim())) {
        const raw = lines[i];
        const indent = Math.min(3, Math.floor(getLeadingSpaces(raw) / 2));
        const m = raw.trim().match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/);
        if (m) {
          items.push({
            checked: m[1].toLowerCase() === 'x',
            text: m[2].trim(),
            indent,
          });
        }
        i++;
      }
      blocks.push({ type: 'task-list', items });
      continue;
    }

    // 8. Ordered List (supports nested indented bullet or numbered lines)
    if (/^\d+\.\s+/.test(line)) {
      const items: ListItemNode[] = [];
      const baseIndent = getLeadingSpaces(rawLine);

      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        if (!curTrim) break;
        const curIndent = getLeadingSpaces(curRaw);

        const numMatch = curTrim.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch && curIndent <= baseIndent + 1) {
          const { title, rest } = splitBoldLeadIn(numMatch[2].trim());
          items.push({
            number: parseInt(numMatch[1], 10),
            title,
            text: rest,
            indent: 0,
          });
          i++;
          continue;
        }

        const nestedBullet = curTrim.match(/^[-*+•]\s+(.*)$/);
        if (nestedBullet && (curIndent > baseIndent || items.length > 0)) {
          const { title, rest } = splitBoldLeadIn(nestedBullet[1].trim());
          const depth = Math.min(3, Math.max(1, Math.floor((curIndent - baseIndent) / 2) || 1));
          items.push({ title, text: rest, indent: depth });
          i++;
          continue;
        }

        if (numMatch && curIndent > baseIndent) {
          const { title, rest } = splitBoldLeadIn(numMatch[2].trim());
          const depth = Math.min(3, Math.max(1, Math.floor((curIndent - baseIndent) / 2) || 1));
          items.push({
            number: parseInt(numMatch[1], 10),
            title,
            text: rest,
            indent: depth,
          });
          i++;
          continue;
        }

        break;
      }

      blocks.push({ type: 'numbered-list', items });
      continue;
    }

    // 9. Bullet List (supports nested indented bullets)
    if (/^[-*+•]\s+/.test(line)) {
      const items: ListItemNode[] = [];
      const baseIndent = getLeadingSpaces(rawLine);

      while (i < lines.length) {
        const curRaw = lines[i];
        const curTrim = curRaw.trim();
        if (!curTrim) break;
        const bulletMatch = curTrim.match(/^[-*+•]\s+(.*)$/);
        if (!bulletMatch) break;

        const curIndent = getLeadingSpaces(curRaw);
        const depth = Math.min(3, Math.max(0, Math.floor((curIndent - baseIndent) / 2)));
        const { title, rest } = splitBoldLeadIn(bulletMatch[1].trim());
        items.push({ title, text: rest, indent: depth });
        i++;
      }

      blocks.push({ type: 'bullet-list', items });
      continue;
    }

    // 10. Standard Paragraph (preserves intentional single line breaks)
    const paragraphLines: string[] = [];
    while (i < lines.length && !isBlockStarter(lines[i], lines[i + 1])) {
      paragraphLines.push(lines[i].trim());
      i++;
    }
    if (paragraphLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        content: paragraphLines.join('\n'),
      });
    }
  }

  return blocks;
}

/**
 * Sleek dark Code Block with language header and one-click Copy button (ChatGPT / Claude style).
 */
function CodeBlockView({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-3.5 rounded-xl overflow-hidden border border-zinc-800/80 bg-zinc-950 text-zinc-100 shadow-sm">
      <div className="flex items-center justify-between px-3.5 py-2 bg-zinc-900/90 border-b border-zinc-800 text-[11px] font-mono text-zinc-400">
        <span className="flex items-center gap-1.5 lowercase tracking-wide">
          <Terminal className="w-3.5 h-3.5 text-zinc-400" />
          <span>{language || 'text'}</span>
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer text-[11px]"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400 font-medium">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[12.5px] font-mono leading-[1.6] scrollbar-thin">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Frontier-grade Markdown message renderer (ChatGPT / Claude / Gemini typography).
 * Automatically unwraps raw JSON study payloads and supports interactive source citations.
 */
export const ChatMessageRenderer: React.FC<ChatMessageRendererProps> = ({
  content,
  isUser,
  citations,
  onOpenCitation,
  variant = 'default',
}) => {
  if (!content) return null;

  if (isUser) {
    return (
      <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
        {content}
      </div>
    );
  }

  const isCompact = variant === 'compact';
  const bodySize = isCompact ? 'text-xs leading-[1.6]' : 'text-[13.5px] sm:text-sm leading-[1.68]';
  const blocks = parseMarkdownBlocks(content);

  if (blocks.length === 0) {
    return (
      <p className={`${bodySize} text-foreground/95 break-words`}>
        {renderContentWithCitations(content, citations, onOpenCitation)}
      </p>
    );
  }

  const indentClass = (depth: number) =>
    depth === 0 ? '' : depth === 1 ? 'pl-5' : depth === 2 ? 'pl-10' : 'pl-14';

  const alignClass = (align?: TableAlign) =>
    align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';

  return (
    <div
      className={`${isCompact ? 'space-y-2.5' : 'space-y-3.5'} text-foreground/95 break-words ${bodySize}`}
    >
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'h1':
            return (
              <h1
                key={idx}
                className={`${
                  isCompact ? 'text-sm mt-3 mb-1.5' : 'text-lg sm:text-xl mt-5 mb-2.5'
                } font-bold tracking-tight text-foreground pb-1.5 border-b border-border/60 first:mt-0`}
                dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(block.content || '') }}
              />
            );

          case 'h2':
            return (
              <h2
                key={idx}
                className={`${
                  isCompact ? 'text-[13px] mt-3 mb-1' : 'text-base sm:text-[17px] mt-5 mb-2'
                } font-semibold tracking-tight text-foreground first:mt-0`}
                dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(block.content || '') }}
              />
            );

          case 'h3':
            return (
              <h3
                key={idx}
                className={`${
                  isCompact ? 'text-xs mt-2.5 mb-1' : 'text-[14.5px] sm:text-[15px] mt-4 mb-1.5'
                } font-semibold text-foreground first:mt-0`}
                dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(block.content || '') }}
              />
            );

          case 'h4':
            return (
              <h4
                key={idx}
                className={`${
                  isCompact ? 'text-xs mt-2 mb-0.5' : 'text-sm mt-3.5 mb-1'
                } font-semibold text-foreground/90 first:mt-0`}
                dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(block.content || '') }}
              />
            );

          case 'hr':
            return <hr key={idx} className="my-4 border-t border-border/70" />;

          case 'math':
            return (
              <div
                key={idx}
                className="my-3 px-4 py-3 rounded-xl bg-muted/50 border border-border/70 text-center overflow-x-auto font-serif text-sm sm:text-base tracking-wide text-foreground"
              >
                {formatDisplayMath(block.content || '')}
              </div>
            );

          case 'task-list':
            return (
              <ul key={idx} className="space-y-1.5 my-2">
                {block.items?.map((item, iIdx) => (
                  <li
                    key={iIdx}
                    className={`flex items-start gap-2 ${indentClass(item.indent)}`}
                  >
                    {item.checked ? (
                      <CheckSquare className="w-4 h-4 text-primary shrink-0 mt-1" />
                    ) : (
                      <Square className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                    )}
                    <span className={item.checked ? 'line-through text-muted-foreground flex-1' : 'flex-1'}>
                      {renderContentWithCitations(item.text, citations, onOpenCitation)}
                    </span>
                  </li>
                ))}
              </ul>
            );

          case 'numbered-list':
            return (
              <ol key={idx} className="space-y-2 my-2">
                {block.items?.map((item, iIdx) => (
                  <li
                    key={iIdx}
                    className={`flex items-start gap-2.5 ${indentClass(item.indent)}`}
                  >
                    {item.number !== undefined ? (
                      <span
                        className={`${
                          item.indent === 0
                            ? 'text-foreground/80 font-semibold min-w-[1.25rem] tabular-nums'
                            : 'text-muted-foreground font-medium min-w-[1rem] tabular-nums'
                        } text-right shrink-0`}
                      >
                        {item.number}.
                      </span>
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/70 shrink-0 mt-[0.6em]" />
                    )}
                    <div className="flex-1 min-w-0">
                      {item.title && (
                        <strong className="font-semibold text-foreground mr-1.5">
                          {item.title}
                          {item.text ? ':' : ''}
                        </strong>
                      )}
                      {item.text && (
                        <span>{renderContentWithCitations(item.text, citations, onOpenCitation)}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            );

          case 'bullet-list':
            return (
              <ul key={idx} className="space-y-1.5 my-2">
                {block.items?.map((item, bIdx) => (
                  <li
                    key={bIdx}
                    className={`flex items-start gap-2.5 ${indentClass(item.indent)}`}
                  >
                    <span
                      className={`${
                        item.indent === 0
                          ? 'w-1.5 h-1.5 rounded-full bg-foreground/65'
                          : item.indent === 1
                          ? 'w-1.5 h-1.5 rounded-full border border-foreground/60 bg-transparent'
                          : 'w-1.5 h-1.5 rounded-[1px] bg-foreground/50'
                      } shrink-0 mt-[0.62em]`}
                    />
                    <div className="flex-1 min-w-0">
                      {item.title && (
                        <strong className="font-semibold text-foreground mr-1.5">
                          {item.title}
                          {item.text ? ':' : ''}
                        </strong>
                      )}
                      {item.text && (
                        <span>{renderContentWithCitations(item.text, citations, onOpenCitation)}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            );

          case 'code':
            return <CodeBlockView key={idx} code={block.content || ''} language={block.language} />;

          case 'quote': {
            const qLines = (block.content || '').split('\n');
            return (
              <blockquote
                key={idx}
                className="border-l-[3px] border-primary/60 bg-muted/40 dark:bg-muted/30 pl-4 pr-3.5 py-2.5 rounded-r-xl my-3 text-foreground/90 space-y-1.5"
              >
                {qLines.map((ql, qIdx) => (
                  <p key={qIdx} className="leading-[1.6]">
                    {renderContentWithCitations(ql, citations, onOpenCitation)}
                  </p>
                ))}
              </blockquote>
            );
          }

          case 'table':
            if (!block.tableData) return null;
            return (
              <div
                key={idx}
                className="overflow-x-auto my-3.5 rounded-xl border border-border/80 shadow-xs"
              >
                <table className="w-full text-xs sm:text-[13px] border-collapse">
                  <thead className="bg-muted/70 text-foreground font-semibold border-b border-border">
                    <tr>
                      {block.tableData.headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className={`px-3.5 py-2.5 whitespace-nowrap ${alignClass(
                            block.tableData?.alignments[hIdx]
                          )}`}
                        >
                          <span dangerouslySetInnerHTML={{ __html: inlineMarkdownToHTML(h) }} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {block.tableData.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="odd:bg-background even:bg-muted/20 hover:bg-muted/40 transition-colors"
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-3.5 py-2.5 text-foreground/90 ${alignClass(
                              block.tableData?.alignments[cIdx]
                            )}`}
                          >
                            {renderContentWithCitations(cell, citations, onOpenCitation)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'paragraph':
          default: {
            const pLines = (block.content || '').split('\n');
            return (
              <p key={idx} className="text-foreground/95">
                {pLines.map((pl, pIdx) => (
                  <React.Fragment key={pIdx}>
                    {renderContentWithCitations(pl, citations, onOpenCitation)}
                    {pIdx < pLines.length - 1 && <br />}
                  </React.Fragment>
                ))}
              </p>
            );
          }
        }
      })}
    </div>
  );
};
