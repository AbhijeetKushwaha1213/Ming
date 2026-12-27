import type { Block, RichText, TextMark } from '@/types/notion';

/**
 * Serialization utilities for converting between Block types and editor content
 */

/**
 * Safely escapes HTML special characters.
 */
function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Validates link URLs to allow only safe navigation schemes.
 */
function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^(?:https?:\/\/|mailto:|\/|#)/i.test(trimmed);
}

/**
 * Safely converts inline markdown formatting (code, links, bold/italic, strikethrough,
 * and lightweight inline math) into sanitized HTML without corrupting code spans.
 */
export function inlineMarkdownToHTML(text: string): string {
  if (!text) return '';

  const protectedSpans: string[] = [];
  const stash = (html: string): string => {
    const idx = protectedSpans.length;
    protectedSpans.push(html);
    return `\uE000SPAN${idx}\uE001`;
  };

  // 1. Protect inline code spans FIRST so inner *, _, ~, or $ are never mangled
  let work = text.replace(/`([^`\n]+)`/g, (_m, code: string) =>
    stash(
      `<code class="px-1.5 py-0.5 rounded-md bg-muted font-mono text-[0.875em] text-foreground border border-border/60">${escapeHTML(code)}</code>`
    )
  );

  // 2. Escape remaining HTML characters
  work = escapeHTML(work);

  // 3. Markdown links: [label](url) — safe schemes only
  work = work.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label: string, rawUrl: string) => {
    const decodedUrl = rawUrl.replace(/&amp;/g, '&').replace(/&quot;/g, '"');
    if (!isSafeUrl(decodedUrl)) return full;
    const safeHref = escapeHTML(decodedUrl);
    const isExternal = /^https?:\/\//i.test(decodedUrl);
    const extraAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    return stash(
      `<a href="${safeHref}"${extraAttrs} class="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary font-medium transition-colors">${label}</a>`
    );
  });

  // 4. Lightweight inline math: $expr$ (skip currency amounts like $100 or $1,200.50)
  work = work.replace(/(^|[^\\$])\$(?!\s)([^$\n]*?[^\s$\\])\$(?!\d)/g, (full, prefix: string, expr: string) => {
    if (/^\d[\d,.\s]*$/.test(expr)) return full;
    const formatted = expr
      .replace(/\\text\{([^}]*)\}/g, '$1')
      .replace(/\\(?:times|cdot)/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/\\pm/g, '±')
      .replace(/\\leq?/g, '≤')
      .replace(/\\geq?/g, '≥')
      .replace(/\\neq/g, '≠')
      .replace(/\\approx/g, '≈')
      .replace(/\\infty/g, '∞')
      .replace(/\\rightarrow|\\to/g, '→')
      .replace(/\\leftarrow/g, '←')
      .replace(/\\sum/g, '∑')
      .replace(/\\prod/g, '∏')
      .replace(/\\int/g, '∫')
      .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
      .replace(/\\alpha/g, 'α')
      .replace(/\\beta/g, 'β')
      .replace(/\\gamma/g, 'γ')
      .replace(/\\delta/g, 'δ')
      .replace(/\\Delta/g, 'Δ')
      .replace(/\\theta/g, 'θ')
      .replace(/\\lambda/g, 'λ')
      .replace(/\\mu/g, 'μ')
      .replace(/\\pi/g, 'π')
      .replace(/\\sigma/g, 'σ')
      .replace(/\\Sigma/g, 'Σ')
      .replace(/\\omega/g, 'ω')
      .replace(/\\Omega/g, 'Ω')
      .replace(/\\log/g, 'log')
      .replace(/\\ln/g, 'ln')
      .replace(/\\sin/g, 'sin')
      .replace(/\\cos/g, 'cos')
      .replace(/\\tan/g, 'tan');
    return `${prefix}${stash(`<span class="font-serif italic px-1 py-0.5 rounded bg-muted/60 text-foreground text-[0.95em]">${formatted}</span>`)}`;
  });

  // 5. Bold + Italic: ***text*** or ___text___
  work = work.replace(/\*\*\*([^*\n]+?)\*\*\*/g, '<strong class="font-semibold text-foreground"><em>$1</em></strong>');
  work = work.replace(/(^|[^\w])___([^_\n]+?)___(?=[^\w]|$)/g, '$1<strong class="font-semibold text-foreground"><em>$2</em></strong>');

  // 6. Bold: **text** or __text__
  work = work.replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="font-semibold text-foreground">$1</strong>');
  work = work.replace(/(^|[^\w])__([^_\n]+?)__(?=[^\w]|$)/g, '$1<strong class="font-semibold text-foreground">$2</strong>');

  // 7. Strikethrough: ~~text~~
  work = work.replace(/~~([^~\n]+?)~~/g, '<del class="line-through text-muted-foreground">$1</del>');

  // 8. Italic: *text* or _text_ (avoiding snake_case identifiers like foo_bar_baz)
  work = work.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  work = work.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>');

  // 9. Restore protected spans
  work = work.replace(/\uE000SPAN(\d+)\uE001/g, (_m, idxStr: string) => protectedSpans[Number(idxStr)] ?? '');

  return work;
}

/**
 * Convert RichText to HTML string for TipTap
 */
export function richTextToHTML(richText: RichText): string {
  if (!richText) return '';
  let html = inlineMarkdownToHTML(richText.text || '');
  
  // Apply marks in order
  if (Array.isArray(richText.marks)) {
    richText.marks.forEach(mark => {
      switch (mark.type) {
        case 'bold':
          if (!html.includes('<strong')) {
            html = `<strong>${html}</strong>`;
          }
          break;
        case 'italic':
          if (!html.includes('<em')) {
            html = `<em>${html}</em>`;
          }
          break;
        case 'underline':
          html = `<u>${html}</u>`;
          break;
        case 'strikethrough':
          html = `<s>${html}</s>`;
          break;
        case 'code':
          if (!html.includes('<code')) {
            html = `<code>${html}</code>`;
          }
          break;
        case 'link':
          html = `<a href="${mark.attrs?.href || ''}">${html}</a>`;
          break;
        case 'color':
          const style = [];
          if (mark.attrs?.color) style.push(`color: ${mark.attrs.color}`);
          if (mark.attrs?.backgroundColor) style.push(`background-color: ${mark.attrs.backgroundColor}`);
          html = `<span style="${style.join('; ')}">${html}</span>`;
          break;
      }
    });
  }
  
  return html;
}

/**
 * Convert HTML string to RichText
 */
export function htmlToRichText(html: string): RichText {
  // Simple parser - in production, use DOMParser
  const text = html.replace(/<[^>]*>/g, '');
  const marks: TextMark[] = [];
  
  if (html.includes('<strong>') || html.includes('<b>')) {
    marks.push({ type: 'bold' });
  }
  if (html.includes('<em>') || html.includes('<i>')) {
    marks.push({ type: 'italic' });
  }
  if (html.includes('<u>')) {
    marks.push({ type: 'underline' });
  }
  if (html.includes('<s>')) {
    marks.push({ type: 'strikethrough' });
  }
  if (html.includes('<code>')) {
    marks.push({ type: 'code' });
  }
  
  // Extract link href
  const linkMatch = html.match(/<a href="([^"]*)">/);
  if (linkMatch) {
    marks.push({ type: 'link', attrs: { href: linkMatch[1] } });
  }
  
  // Extract color styles
  const styleMatch = html.match(/style="([^"]*)"/);
  if (styleMatch) {
    const colorMatch = styleMatch[1].match(/color:\s*([^;]*)/);
    const bgMatch = styleMatch[1].match(/background-color:\s*([^;]*)/);
    if (colorMatch || bgMatch) {
      marks.push({
        type: 'color',
        attrs: {
          color: colorMatch?.[1],
          backgroundColor: bgMatch?.[1],
        },
      });
    }
  }
  
  return { text, marks };
}

/**
 * Convert Block to HTML for rendering
 */
export function blockToHTML(block: Block): string {
  switch (block.type) {
    case 'text':
      return `<p>${richTextToHTML(block.content)}</p>`;
    
    case 'heading1':
      return `<h1>${richTextToHTML(block.content)}</h1>`;
    
    case 'heading2':
      return `<h2>${richTextToHTML(block.content)}</h2>`;
    
    case 'heading3':
      return `<h3>${richTextToHTML(block.content)}</h3>`;
    
    case 'bulletList':
      return `<ul>${block.items.map(item => `<li>${richTextToHTML(item)}</li>`).join('')}</ul>`;
    
    case 'numberedList':
      return `<ol>${block.items.map(item => `<li>${richTextToHTML(item)}</li>`).join('')}</ol>`;
    
    case 'checkbox':
      return `<div><input type="checkbox" ${block.checked ? 'checked' : ''} /> ${richTextToHTML(block.content)}</div>`;
    
    case 'quote':
      return `<blockquote>${richTextToHTML(block.content)}</blockquote>`;
    
    case 'callout':
      return `<div class="callout" style="background-color: ${block.backgroundColor || '#f0f0f0'}">${block.icon || '💡'} ${richTextToHTML(block.content)}</div>`;
    
    case 'code':
      return `<pre><code class="language-${block.language || 'text'}">${block.content}</code></pre>`;
    
    case 'image':
      return `<img src="${block.url}" alt="${block.caption}" width="${block.width}" height="${block.height}" />`;
    
    case 'file':
      return `<div class="file-block"><a href="#" data-file-id="${block.file_id}">${block.filename}</a> (${formatFileSize(block.file_size)})</div>`;
    
    case 'embed':
      return `<div class="embed-block"><iframe src="${block.url}"></iframe></div>`;
    
    case 'divider':
      return '<hr />';
    
    case 'toc':
      return '<div class="toc">Table of Contents</div>';
    
    case 'table':
      return `
        <table>
          <thead>
            <tr>${block.columns.map(col => `<th>${col.name}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${block.rows.map(row => `
              <tr>${block.columns.map(col => `<td>${row.cells[col.id] || ''}</td>`).join('')}</tr>
            `).join('')}
          </tbody>
        </table>
      `;
    
    default:
      return '';
  }
}

/**
 * Format file size for display
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Parse HTML content back to Block
 * This is a simplified version - in production, use a proper HTML parser
 */
export function htmlToBlock(html: string, type: Block['type'], blockId: string): Partial<Block> {
  const now = new Date().toISOString();
  
  switch (type) {
    case 'text':
    case 'heading1':
    case 'heading2':
    case 'heading3':
      return {
        type,
        content: htmlToRichText(html),
        updated_at: now,
      };
    
    default:
      return { updated_at: now };
  }
}
