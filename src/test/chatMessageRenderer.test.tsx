import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChatMessageRenderer } from '@/components/chat/ChatMessageRenderer';
import { cleanAiResponseToReadableNotes } from '@/utils/notesFormatter';
import { inlineMarkdownToHTML } from '@/components/notion/editor/serialization';

describe('Frontier-Grade AI Formatting & JSON Unwrapping', () => {
  describe('inlineMarkdownToHTML', () => {
    it('protects inline code spans from italic/bold mangling', () => {
      const html = inlineMarkdownToHTML('Use `my_var_name` and `a*b*c` safely with **bold** text.');
      expect(html).toContain('>my_var_name</code>');
      expect(html).toContain('>a*b*c</code>');
      expect(html).not.toContain('<em>var</em>');
      expect(html).toContain('<strong');
      expect(html).toContain('>bold</strong>');
    });

    it('renders safe links and blocks javascript: URLs', () => {
      const safe = inlineMarkdownToHTML('Read [MDN Docs](https://developer.mozilla.org).');
      expect(safe).toContain('href="https://developer.mozilla.org"');
      expect(safe).toContain('target="_blank"');

      const unsafe = inlineMarkdownToHTML('Bad [click](javascript:alert(1)).');
      expect(unsafe).not.toContain('<a ');
      expect(unsafe).not.toContain('href=');
    });
  });

  describe('cleanAiResponseToReadableNotes', () => {
    it('unwraps single-field JSON answer wrappers', () => {
      const raw = JSON.stringify({ answer: '## Overview\n\nBinary search runs in **O(log n)** time.' });
      const cleaned = cleanAiResponseToReadableNotes(raw);
      expect(cleaned).toBe('## Overview\n\nBinary search runs in **O(log n)** time.');
      expect(cleaned).not.toContain('{"answer"');
    });

    it('unwraps flashcards and quiz JSON payloads into readable Markdown', () => {
      const flashcards = JSON.stringify({
        flashcards: [{ question: 'What is a stack?', answer: 'A LIFO data structure.', hint: 'Last In First Out' }],
      });
      const cleaned = cleanAiResponseToReadableNotes(flashcards);
      expect(cleaned).toContain('## Flashcards');
      expect(cleaned).toContain('What is a stack?');
      expect(cleaned).not.toContain('"flashcards"');
    });

    it('salvages truncated JSON notes objects without showing raw braces', () => {
      const truncated = `\`\`\`json\n{\n  "notes": {\n    "title": "TCP vs UDP",\n    "summary": "Core transport layer protocols.",\n    "key_points": [\n      {"heading": "TCP", "content": "Reliable, ordered, connection-oriented."},\n      {"heading": "UDP", "content": "Fast, connectionless`;
      const cleaned = cleanAiResponseToReadableNotes(truncated);
      expect(cleaned).toContain('# TCP vs UDP');
      expect(cleaned).toContain('Core transport layer protocols.');
      expect(cleaned).toContain('Reliable, ordered, connection-oriented.');
      expect(cleaned).not.toContain('"key_points"');
    });

    it('preserves intentional JSON code examples in tutorials', () => {
      const tutorial = 'Here is a sample `package.json`:\n\n```json\n{\n  "name": "express",\n  "version": "4.18.2"\n}\n```';
      const cleaned = cleanAiResponseToReadableNotes(tutorial);
      expect(cleaned).toContain('```json');
      expect(cleaned).toContain('"name": "express"');
    });
  });

  describe('ChatMessageRenderer', () => {
    it('renders headings, nested lists, task lists, blockquotes, math, code blocks, hr, and GFM tables', () => {
      const md = [
        '## Operating Systems',
        '',
        'A quick comparison:',
        '',
        '| Algorithm | Preemptive | Notes |',
        '| :--- | :---: | ---: |',
        '| FCFS | No | Uses `a\\|b` |',
        '| Round Robin | Yes | Fair |',
        '',
        '---',
        '',
        '#### Key Formula',
        '',
        '$$\\frac{1}{(1-p) + p/s}$$',
        '',
        '- **Outer Point**: explanation',
        '  - Nested detail',
        '',
        '- [x] Completed step',
        '- [ ] Next step',
        '',
        '> Remember to check edge cases.',
        '',
        '```python',
        'def fib(n): return n if n < 2 else fib(n-1) + fib(n-2)',
        '```',
      ].join('\n');

      const { container } = render(<ChatMessageRenderer content={md} />);
      expect(screen.getByRole('heading', { level: 2, name: 'Operating Systems' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 4, name: 'Key Formula' })).toBeInTheDocument();
      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(screen.getByText('Round Robin')).toBeInTheDocument();
      expect(screen.getByText('Nested detail')).toBeInTheDocument();
      expect(screen.getByText('Completed step')).toBeInTheDocument();
      expect(screen.getByText('Remember to check edge cases.')).toBeInTheDocument();
      expect(screen.getByText('python')).toBeInTheDocument();
      expect(screen.getByText('Copy code')).toBeInTheDocument();
      expect(container.querySelector('hr')).toBeInTheDocument();
      expect(container.textContent).toContain('(1) / ((1-p) + p/s)');
    });

    it('renders raw JSON notes responses as formatted prose instead of JSON', () => {
      const rawJson = JSON.stringify({
        notes: {
          title: 'Binary Trees',
          summary: 'Hierarchical data structures where each node has at most two children.',
          key_points: [{ heading: 'BST Property', content: 'Left < Root < Right', importance: 'high' }],
        },
      });
      render(<ChatMessageRenderer content={rawJson} />);
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Binary Trees');
      expect(screen.getByText(/Hierarchical data structures/)).toBeInTheDocument();
      expect(screen.queryByText(/"key_points"/)).not.toBeInTheDocument();
    });
  });
});
