import type { ReactNode } from "react";

interface SimpleMarkdownProps {
  content: string;
}

function renderInline(text: string): ReactNode[] {
  // Parse **bold** and `code` segments safely
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#F2F4F7]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded-[4px] bg-[#1A1D21] px-1 py-0.5 text-[12px] text-[#F2F4F7] tabular-nums"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export function SimpleMarkdown({ content }: SimpleMarkdownProps) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keyBase: string) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={keyBase}
        className={`my-2 space-y-1.5 pl-5 text-[13px] leading-relaxed text-[#D1D5DB] ${
          isOrdered ? "list-decimal" : "list-disc"
        }`}
      >
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInline(item.text)}</li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`list-${index}`);
      return;
    }

    if (line.startsWith("### ")) {
      flushList(`list-${index}`);
      blocks.push(
        <h3
          key={`h3-${index}`}
          className="mt-4 first:mt-0 mb-1.5 text-[14px] font-semibold text-[#F2F4F7]"
        >
          {renderInline(line.slice(4))}
        </h3>
      );
      return;
    }

    if (line.startsWith("## ")) {
      flushList(`list-${index}`);
      blocks.push(
        <h2
          key={`h2-${index}`}
          className="mt-4 first:mt-0 mb-2 text-[15px] font-semibold text-[#F2F4F7]"
        >
          {renderInline(line.slice(3))}
        </h2>
      );
      return;
    }

    const unorderedMatch = /^[-*]\s+(.+)$/.exec(line);
    if (unorderedMatch) {
      if (listItems.length > 0 && listItems[0].ordered) {
        flushList(`list-${index}`);
      }
      listItems.push({ ordered: false, text: unorderedMatch[1] });
      return;
    }

    const orderedMatch = /^\d+\.\s+(.+)$/.exec(line);
    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) {
        flushList(`list-${index}`);
      }
      listItems.push({ ordered: true, text: orderedMatch[1] });
      return;
    }

    flushList(`list-${index}`);
    blocks.push(
      <p key={`p-${index}`} className="my-1.5 text-[13px] leading-relaxed text-[#D1D5DB] tabular-nums">
        {renderInline(line)}
      </p>
    );
  });

  flushList("list-end");

  return <div className="space-y-1 tabular-nums">{blocks}</div>;
}
