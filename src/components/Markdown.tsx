import ReactMarkdown from 'react-markdown';

/** Renders Gemini's markdown (bold, lists, links). Raw HTML is never rendered. */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="md">
      <ReactMarkdown components={{ a: (props) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}>{children}</ReactMarkdown>
    </div>
  );
}
