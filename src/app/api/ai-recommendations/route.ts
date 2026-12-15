import { authenticate, readJson } from '@/lib/rank-http';
import { NextResponse } from 'next/server';

const hasCoreAuditMetrics = (audit: any) =>
  audit.keyword !== null &&
  audit.page_url !== null &&
  audit.internal_links !== null &&
  audit.external_links !== null &&
  audit.missing_alt_images !== null &&
  audit.canonical_url !== null &&
  audit.schema_present !== null &&
  audit.pagespeed_score !== null &&
  audit.seo_score !== null &&
  audit.accessibility_score !== null &&
  audit.lcp !== null &&
  audit.cls !== null;

const latestAuditPerPage = (audits: any[] = []) => {
  const latest = new Map<string, any>();

  audits.forEach((audit) => {
    const key = `${audit.keyword || ''}|${audit.page_url || ''}`;

    if (hasCoreAuditMetrics(audit) && !latest.has(key)) {
      latest.set(key, audit);
    }
  });

  return Array.from(latest.values());
};

export async function GET() {
  return NextResponse.json({
    status: 'working',
    message: 'AI Recommendations API is running',
  });
}

export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (auth.error) return auth.error;
  const ollama = process.env.RANKFINDER_OLLAMA_URL;
  if (!ollama) return NextResponse.json({recommendation: 'The optional local AI service is not configured.'}, {status: 503});
  try {
    const body = await readJson(req, 512_000) as any;

    const {
      website,
      rankings = [],
      changes = [],
      audits = [],
      top10,
      top20,
      avgRank,
    } = body;

    const auditsForPrompt = latestAuditPerPage(
      Array.isArray(audits) ? audits : []
    );
    
    const auditContext = auditsForPrompt
  ?.map(
    (audit: any) => `
KEYWORD:
${audit.keyword}

PAGE URL:
${audit.page_url}

TITLE:
${audit.title}

META DESCRIPTION:
${audit.meta_description}

H1:
${JSON.stringify(audit.h1)}

H2:
${JSON.stringify(audit.h2)}

WORD COUNT:
${audit.word_count}

IMAGES:
${audit.images}

LINKS:
${audit.links}

INTERNAL LINKS:
${audit.internal_links}

EXTERNAL LINKS:
${audit.external_links}

MISSING ALT IMAGES:
${audit.missing_alt_images}

CANONICAL URL:
${audit.canonical_url}

SCHEMA PRESENT:
${audit.schema_present}

PAGESPEED SCORE:
${audit.pagespeed_score}

SEO SCORE:
${audit.seo_score}

ACCESSIBILITY SCORE:
${audit.accessibility_score}

LCP:
${audit.lcp}

CLS:
${audit.cls}

INP:
${audit.inp}

INTERNAL LINKS DATA:
${JSON.stringify(audit.internal_links_data)}

EXTERNAL LINKS DATA:
${JSON.stringify(audit.external_links_data)}

MISSING ALT IMAGES DATA:
${JSON.stringify(audit.missing_alt_images_data)}

IMAGES DATA:
${JSON.stringify(audit.images_data)}

CONTENT:
${audit.content?.slice(0, 1500) || ''}
`
  )
  .join('\n\n========================\n\n');


    const prompt = `
You are an expert SEO consultant.

WEBSITE:
${website}

TOP 10 KEYWORDS:
${top10}

TOP 20 KEYWORDS:
${top20}

AVERAGE RANK:
${avgRank}

RANKINGS:
${JSON.stringify(rankings, null, 2)}

RANKING CHANGES:
${JSON.stringify(changes, null, 2)}

AUDIT DATA:
${auditContext}

TASK:

Analyze the ranking data and audit data together.

IMPORTANT:

- Use ONLY the provided data.
- Never invent SEO issues.
- Never invent duplicate content issues.
- Never invent backlink issues.
- Never invent technical SEO issues.
- Never assume a title, H1 or meta description is bad.
- Never recommend changing a title, H1 or meta description unless the audit data clearly supports it.
- If evidence is not present, say "Not supported by audit data."
- Reference exact URLs.
- Reference exact keywords.
- Reference exact titles.
- Reference exact H1s.
- Reference exact word counts.
- Use ranking data when explaining opportunities.

==================================================
TECHNICAL AUDIT REQUIREMENTS
==================================================

You MUST analyze:

- pagespeed_score
- seo_score
- accessibility_score
- lcp
- cls
- inp
- internal_links
- external_links
- missing_alt_images
- canonical_url
- schema_present
- images
- links
- word_count

For every recommendation use:

Metric:
Actual Value:
Finding:
Recommendation:

Rules:

- If PageSpeed Score is below 50, flag performance as a priority issue.
- If LCP is above 2500ms, cite the exact value.
- If CLS is above 0.1, cite the exact value.
- If INP is above 200ms, cite the exact value.
- If Missing Alt Images is greater than 0, cite the exact count.
- If Schema Present is false, cite that value before recommending schema.
- If Canonical URL is empty, cite that value before recommending canonical fixes.
- Do NOT recommend title, H1, or meta description changes unless audit evidence clearly supports it.
- Always prioritize technical findings before content recommendations.

OUTPUT FORMAT:

# Executive Summary

Brief overview of ranking performance.

# Technical Metrics

For each analyzed page:

URL:
Keyword:
PageSpeed Score:
SEO Score:
Accessibility Score:
LCP:
CLS:
INP:

Technical Findings:
(List only findings supported by audit data)

# Top Performing Pages

For each strong page:

URL:
Keyword:
Rank:
Title:
Why it is performing well based on available audit data.

# Pages With Improvement Opportunities

Only include pages supported by the data.

URL:
Keyword:
Rank:

Metric:
Actual Value:
Finding:
Recommendation:

# Priority Actions

List the highest impact opportunities supported by the data.

If no opportunity is supported by the audit data, write:

"No issue detected in the audit data."

When analyzing internal linking, images, alt text,
or external links, use the actual data provided.

Do not rely only on counts.

Reference exact URLs, image sources,
and missing alt image sources whenever possible.

`;

    const response = await fetch(
      new URL('/api/generate', ollama),
      {
        method: 'POST',
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(30000)]),
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: process.env.RANKFINDER_OLLAMA_MODEL || 'llama3',
          prompt,
          stream: false,
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Ollama error: ${response.status}`);
    }

    const data = await response.json();

    return NextResponse.json({
      success: true,
      recommendation: data.response,
    });
  } catch {

    return NextResponse.json(
      {
        success: false,
        recommendation: 'Failed to generate recommendations',
      },
      { status: 500 }
    );
  }
}
