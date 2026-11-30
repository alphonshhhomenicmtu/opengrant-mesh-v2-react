import { Check, Copy } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';

interface JsonViewerProps {
  data: unknown;
  title?: string;
  maxHeightClass?: string;
  rawHref?: string;
}

function tokenizeJsonLine(line: string, lineIdx: number): ReactNode[] {
  const tokens: ReactNode[] = [];
  const regex =
    /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(
        <span key={`${lineIdx}-p-${partIdx++}`} className="text-slate-400">
          {line.slice(lastIndex, match.index)}
        </span>
      );
    }

    const token = match[0];
    let cls = 'text-amber-300'; // number
    if (token.startsWith('"')) {
      cls = token.endsWith(':') ? 'text-indigo-300' : 'text-emerald-300';
    } else if (token === 'true' || token === 'false') {
      cls = 'text-sky-300';
    } else if (token === 'null') {
      cls = 'text-rose-300';
    }

    tokens.push(
      <span key={`${lineIdx}-t-${partIdx++}`} className={cls}>
        {token}
      </span>
    );
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push(
      <span key={`${lineIdx}-tail`} className="text-slate-400">
        {line.slice(lastIndex)}
      </span>
    );
  }

  return tokens;
}

export function JsonViewer({
  data,
  title,
  maxHeightClass = 'max-h-[460px]',
  rawHref,
}: JsonViewerProps) {
  const [copied, setCopied] = useState(false);

  const formatted = useMemo(() => JSON.stringify(data, null, 2), [data]);
  const lines = useMemo(() => formatted.split('\n'), [formatted]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#1F2A44] bg-[#0D1326] overflow-hidden">
      {(title || rawHref) && (
        <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-[#1F2A44] bg-[#131A2E]">
          <span className="font-mono text-xs text-slate-200 truncate">{title ?? 'JSON'}</span>
          <div className="flex items-center gap-3 shrink-0">
            {rawHref && (
              <a
                href={rawHref}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-indigo-300 hover:text-indigo-200 transition-colors whitespace-nowrap"
              >
                Open Raw
              </a>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#2A3759] bg-[#0B1020] text-xs font-medium text-slate-200 hover:border-indigo-400/60 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy JSON</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
      <div className={`overflow-auto ${maxHeightClass} p-3 font-mono text-xs leading-6`}>
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[#131A2E]/70">
                <td className="select-none pr-4 text-right text-slate-600 tabular-nums align-top w-10">
                  {idx + 1}
                </td>
                <td className="whitespace-pre text-slate-200">{tokenizeJsonLine(line, idx)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
