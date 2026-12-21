import type { ReactNode } from 'react';

function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    const key = `${keyPrefix}-${i}`;
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={key} className="font-semibold text-[#F7F1E5]">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded-md bg-[#0A0E17] border border-[#D6B87C]/20 font-mono text-[12px] text-[#E7CFA2] break-all"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={key}>{tok}</span>;
  });
}

export function FormattedSupportText({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);

  return (
    <div className="space-y-2.5 text-[13.5px] sm:text-sm leading-[1.6] text-[#DFD8CA]">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
        if (lines.length === 0) return null;

        return (
          <div key={`b-${bIdx}`} className="space-y-1.5">
            {lines.map((rawLine, lIdx) => {
              const trimmed = rawLine.trim();
              const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
              if (numMatch) {
                return (
                  <div key={`l-${bIdx}-${lIdx}`} className="flex items-start gap-2.5 pl-0.5">
                    <span className="font-mono tabular-nums text-[11px] font-semibold text-[#D6B87C] mt-[3px] min-w-[16px] shrink-0">
                      {numMatch[1]}.
                    </span>
                    <span className="flex-1 min-w-0">
                      {renderInline(numMatch[2], `n-${bIdx}-${lIdx}`)}
                    </span>
                  </div>
                );
              }
              if (/^[-•]\s+/.test(trimmed)) {
                return (
                  <div key={`l-${bIdx}-${lIdx}`} className="flex items-start gap-2.5 pl-2">
                    <span
                      aria-hidden="true"
                      className="w-1 h-1 rounded-full bg-[#D6B87C]/80 mt-[9px] shrink-0"
                    />
                    <span className="flex-1 min-w-0">
                      {renderInline(trimmed.replace(/^[-•]\s+/, ''), `u-${bIdx}-${lIdx}`)}
                    </span>
                  </div>
                );
              }
              return (
                <p key={`l-${bIdx}-${lIdx}`} className="min-w-0">
                  {renderInline(trimmed, `p-${bIdx}-${lIdx}`)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
