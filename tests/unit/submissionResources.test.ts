import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SubmissionResources } from '../../src/components/tasks/SubmissionResources';

describe('Submission resources', () => {
  it('handles legacy submissions without external links', () => {
    expect(renderToStaticMarkup(createElement(SubmissionResources, {
      submission: { attachments: [] },
    }))).toBe('');
  });

  it('renders legacy attachments and collaboration links while blocking invalid URL schemes', () => {
    const html = renderToStaticMarkup(createElement(SubmissionResources, {
      submission: {
        attachments: [{
          name: 'Proof.pdf',
          url: 'https://example.com/proof.pdf',
          storagePath: 'task_submissions/task/member/proof.pdf',
          contentType: 'application/pdf',
          sizeBytes: 10,
          uploadedByUid: 'member',
          uploadedAt: '2026-01-01T00:00:00.000Z',
        }],
        externalLinks: ['https://example.com/edit', 'javascript:alert(1)'],
      },
    }));
    expect(html).toContain('href="https://example.com/proof.pdf"');
    expect(html).toContain('href="https://example.com/edit"');
    expect(html).toContain('Collaboration link 2 (invalid link)');
    expect(html).not.toContain('javascript:');
  });
});
