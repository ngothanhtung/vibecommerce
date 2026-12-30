/** Structured data for search engines (schema.org), built by src/lib/structured-data.ts; null = nothing to say. */
export function JsonLd({ data }: { data: object | null }) {
  if (!data) return null;
  // "<" is escaped so no text of the store can close the script element.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replaceAll("<", "\\u003c") }} />;
}
