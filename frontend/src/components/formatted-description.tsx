"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface FormattedDescriptionProps {
  text: string;
  className?: string;
}

type Block =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "labeled"; label: string; value: string };

const BULLET_PREFIX_RE = /^(?:•|\*|-|–)\s+(.*)$/;
const LABELED_LINE_RE = /^([^:\n]{2,36}):\s+(.+)$/;

function isHeadingLine(line: string, nextNonEmpty?: string): boolean {
  if (!nextNonEmpty || !BULLET_PREFIX_RE.test(nextNonEmpty)) return false;
  return line.length <= 40 && !line.endsWith(".") && !line.endsWith("!");
}

function parseBlocks(raw: string): Block[] {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim());

  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line) {
      i += 1;
      continue;
    }

    // Bullet list group
    if (BULLET_PREFIX_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const current = lines[i];
        if (!current) {
          i += 1;
          break;
        }
        const m = current.match(BULLET_PREFIX_RE);
        if (!m) break;
        const item = m[1].trim();
        if (item) items.push(item);
        i += 1;
      }
      if (items.length > 0) {
        blocks.push({ type: "bullets", items });
      }
      continue;
    }

    // Look ahead to the next non-empty line for heading detection
    let j = i + 1;
    while (j < lines.length && !lines[j]) j += 1;
    const nextNonEmpty = j < lines.length ? lines[j] : undefined;

    if (isHeadingLine(line, nextNonEmpty)) {
      blocks.push({ type: "heading", text: line.replace(/:$/, "").trim() });
      i += 1;
      continue;
    }

    // Labeled closing line such as "Ideal For: ..." (works across EN/GU/HI/ES/FR)
    const labeledMatch = line.match(LABELED_LINE_RE);
    if (
      labeledMatch &&
      blocks.some((b) => b.type === "bullets") &&
      line.length <= 180
    ) {
      blocks.push({
        type: "labeled",
        label: labeledMatch[1].trim(),
        value: labeledMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Paragraph (join consecutive non-bullet plain lines until blank line or structural block)
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i] && !BULLET_PREFIX_RE.test(lines[i])) {
      let k = i + 1;
      while (k < lines.length && !lines[k]) k += 1;
      const upcoming = k < lines.length ? lines[k] : undefined;
      if (isHeadingLine(lines[i], upcoming)) break;
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: "paragraph", text: paraLines.join(" ") });
  }

  return blocks;
}

export function FormattedDescription({ text, className }: FormattedDescriptionProps) {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);

  if (blocks.length === 0) return null;

  return (
    <div className={cn("space-y-3.5 text-sm leading-relaxed text-foreground", className)}>
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          return (
            <h4 key={index} className="pt-0.5 text-sm font-semibold text-foreground">
              {block.text}
            </h4>
          );
        }
        if (block.type === "bullets") {
          return (
            <ul
              key={index}
              className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground marker:text-muted-foreground"
            >
              {block.items.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          );
        }
        if (block.type === "labeled") {
          return (
            <p key={index} className="text-sm leading-relaxed text-foreground">
              <span className="font-semibold">{block.label}:</span> {block.value}
            </p>
          );
        }
        return (
          <p key={index} className="text-sm leading-relaxed text-foreground">
            {block.text}
          </p>
        );
      })}
    </div>
  );
}
