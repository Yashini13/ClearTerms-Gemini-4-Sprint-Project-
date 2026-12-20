import React from 'react';

/**
 * Strips markdown emphasis (**bold**, __bold__) and leading bullet markers (- , • , * )
 * so TTS and browser speechSynthesis read clean spoken sentences without punctuation noise.
 */
export function stripMarkdownForSpeech(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^[-*•]+\s+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/__(.+?)__/g, '$1')
        .replace(/\*/g, '')
        .trim()
    )
    .filter(Boolean);

  return lines.join('. ').replace(/\.\s*\./g, '.').trim();
}

function renderBoldSegments(line: string): React.ReactNode[] {
  const segments = line.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export interface FormattedBulletTextProps {
  text: string;
  bullets?: readonly string[];
  className?: string;
}

/**
 * Safely renders multi-line bulleted text and **bold** spans using pure React elements
 * (zero dangerouslySetInnerHTML).
 */
export function FormattedBulletText({
  text,
  bullets,
  className = '',
}: FormattedBulletTextProps) {
  const directBullets = (bullets ?? [])
    .map((b) => b.trim().replace(/^[-*•]+\s+/, ''))
    .filter(Boolean);

  if (directBullets.length > 0) {
    return (
      <ul className={`space-y-2 text-sm text-ink leading-relaxed ${className}`}>
        {directBullets.map((cleanLine, idx) => (
          <li key={idx} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-2 h-1.5 w-1.5 rounded-full bg-primary shrink-0"
            />
            <span className="flex-1">{renderBoldSegments(cleanLine)}</span>
          </li>
        ))}
      </ul>
    );
  }

  const normalized = text.replace(/\s+[-•]\s+(?=\*\*)/g, '\n- ');
  const lines = normalized
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return null;
  }

  const hasBullets = lines.some((l) => /^[-*•]\s+/.test(l));
  const shouldRenderAsList = hasBullets || lines.length > 1;

  if (!shouldRenderAsList) {
    return (
      <p className={`text-sm text-ink leading-relaxed ${className}`}>
        {renderBoldSegments(lines[0])}
      </p>
    );
  }

  return (
    <ul className={`space-y-2 text-sm text-ink leading-relaxed ${className}`}>
      {lines.map((rawLine, idx) => {
        const cleanLine = rawLine.replace(/^[-*•]+\s+/, '');
        return (
          <li key={idx} className="flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-2 h-1.5 w-1.5 rounded-full bg-primary shrink-0"
            />
            <span className="flex-1">{renderBoldSegments(cleanLine)}</span>
          </li>
        );
      })}
    </ul>
  );
}
