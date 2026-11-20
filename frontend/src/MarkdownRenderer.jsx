import { useMemo } from "react";
import { marked } from "marked";

// Configura marked para GFM (GitHub Flavored Markdown) e quebras de linha automáticas
marked.setOptions({
  gfm: true,
  breaks: true,
});

export default function MarkdownRenderer({ content = "", className = "" }) {
  const html = useMemo(() => {
    if (!content) return "";
    try {
      return marked.parse(String(content));
    } catch {
      return content;
    }
  }, [content]);

  return (
    <div
      className={`markdown-body ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
