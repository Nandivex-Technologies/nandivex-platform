import { useId } from 'react';

// Letters store one bullet per line. The editor uses blank lines between terms.
export const readPolicyTerms = (text) => text
  .split(/\r?\n/)
  .map((line) => line.replace(/^\s*•\s*/, '').trim())
  .filter(Boolean)
  .join('\n\n');

const paragraphs = (value) => value
  .replace(/\r\n?/g, '\n')
  .split(/\n[\t ]*\n+/)
  .map((paragraph) => paragraph.trim().replace(/^•\s*/, '').replace(/[\t ]*\n[\t ]*/g, ' '))
  .filter(Boolean);

export const writePolicyTerms = (value) => paragraphs(value).map((text) => `• ${text}`).join('\n');
export const writePolicyParagraphs = (value) => paragraphs(value).join('\n');

export default function PolicyTerms({ value, onChange, disabled = false, label = 'Policy terms', itemLabel = 'term', pluralLabel = 'terms' }) {
  const helpId = useId();
  const count = paragraphs(value).length;

  return (
    <div className="space-y-2">
      <textarea
        aria-label={label}
        aria-describedby={helpId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        rows={12}
        placeholder={`Write a ${itemLabel}, then leave a blank line before the next one.`}
        className="field min-h-56 resize-y leading-relaxed"
      />
      <div className="flex flex-wrap items-start justify-between gap-2 text-xs text-muted">
        <p id={helpId}>Leave a blank line between {pluralLabel}. Each paragraph becomes one bullet.</p>
        <span className="whitespace-nowrap font-medium tabular-nums">{count} {count === 1 ? itemLabel : pluralLabel}</span>
      </div>
    </div>
  );
}
