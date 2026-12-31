"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Model text is shown as plain formatting only. Links and images are never followed or loaded, because a model could invent them. */
export function AgentOutput({ text }: { text: string }) {
  return <div className="prose-lo text-sm"><ReactMarkdown remarkPlugins={[remarkGfm]} allowedElements={["p", "h1", "h2", "h3", "h4", "ul", "ol", "li", "strong", "em", "br", "code", "blockquote", "table", "thead", "tbody", "tr", "th", "td"]} unwrapDisallowed>{text}</ReactMarkdown></div>;
}
