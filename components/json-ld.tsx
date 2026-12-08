import { jsonLdString, type JsonLd as JsonLdData } from "@/lib/seo";

/** Structured data for search engines (lib/seo.ts builds it). */
export function JsonLd({ data }: { data: JsonLdData | JsonLdData[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
