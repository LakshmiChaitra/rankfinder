import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import { supabase } from '@/lib/supabase';
import { authenticate, json, readJson } from '@/lib/rank-http';
import { fetchPublicHtml } from '@/lib/public-page';

export async function POST(req: Request) {
  const auth = await authenticate(req);
  if (auth.error) return auth.error;
  try {
    const {website, keyword, pageUrl} = await readJson(req, 4096) as Record<string, unknown>;
    if (typeof website !== 'string' || typeof keyword !== 'string' || typeof pageUrl !== 'string' ||
        !website || !keyword || !pageUrl || pageUrl.length > 2048) {
      return json({error: 'Select a ranking result to audit.'}, 400);
    }
    const {client, user} = auth.session;
    const {data: scans, error} = await client.from('scans').select('id')
      .eq('user_id', user.id).eq('website', website).order('scan_date', {ascending:false}).limit(40);
    if (error || !scans?.length) return json({error: 'Ranking result was not found.'}, 404);
    const {data: matches} = await client.from('ranking_results').select('id').in('scan_id', scans.map((row) => row.id))
      .eq('keyword', keyword).eq('ranking_url', pageUrl).eq('request_status', 'found').limit(1);
    if (!matches?.length) return json({error: 'Ranking result was not found.'}, 404);
    const html = await fetchPublicHtml(pageUrl, AbortSignal.any([req.signal, AbortSignal.timeout(10000)]));

    const $ = cheerio.load(html);

    const domain = new URL(pageUrl).hostname;


    const imagesData = $('img')
  .map((_, img) => ({
    src: $(img).attr('src') || '',
    alt: $(img).attr('alt') || '',
  }))
  .get();


    // TITLE
    const title = $('title').text().trim();

    // META DESCRIPTION
    const metaDescription =
      $('meta[name="description"]').attr('content') || '';

    // H1
    const h1 = $('h1')
      .map((_, el) => $(el).text().trim())
      .get();

    // H2
    const h2 = $('h2')
      .map((_, el) => $(el).text().trim())
      .get();

    // IMAGES
    const images = $('img').length;

    // ALL LINKS
    const links = $('a').length;

    // INTERNAL LINKS
    const internalLinksData = $('a')
  .map((_, el) => $(el).attr('href'))
  .get()
  .filter((link) => {
    if (!link) return false;

    return (
      link.startsWith('/') ||
      link.includes(domain)
    );
  });

    const internalLinkCount = internalLinksData.length;

    // EXTERNAL LINKS
    const externalLinksData = $('a')
  .map((_, el) => $(el).attr('href'))
  .get()
  .filter((link) => {
    if (!link) return false;

    return (
      link.startsWith('http') &&
      !link.includes(domain)
    );
  });

const externalLinkCount = externalLinksData.length;

    // MISSING ALT IMAGES
    const missingAltImagesData = $('img')
  .filter((_, img) => !$(img).attr('alt'))
  .map((_, img) => ({
    src: $(img).attr('src') || '',
  }))
  .get();

const missingAltImages =
  missingAltImagesData.length;

    // CANONICAL
    const canonicalUrl =
      $('link[rel="canonical"]').attr('href') || '';

    // SCHEMA
    const schemaPresent =
      $('script[type="application/ld+json"]').length > 0;
const psiRes = await fetch(
  `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(
    pageUrl
  )}&strategy=mobile&category=PERFORMANCE&category=SEO&category=ACCESSIBILITY&key=${process.env.PAGESPEED_API_KEY}`
);

const psi = await psiRes.json();

if (!psiRes.ok || psi?.error || !psi?.lighthouseResult) {
  throw new Error(
    psi?.error?.message || 'PageSpeed Insights did not return Lighthouse data'
  );
}

const lighthouse = psi?.lighthouseResult;

const categories = lighthouse?.categories ?? {};
const audits = lighthouse?.audits ?? {};

const pagespeedScore =
typeof categories.performance?.score === 'number'
  ? Math.round(categories.performance.score * 100)
  : null;

const seoScore =
typeof categories.seo?.score === 'number'
  ? Math.round(categories.seo.score * 100)
  : null;

const accessibilityScore =
typeof categories.accessibility?.score === 'number'
  ? Math.round(categories.accessibility.score * 100)
  : null;

if (
  pagespeedScore === null ||
  seoScore === null ||
  accessibilityScore === null
) {
  throw new Error('PageSpeed Insights response is missing category scores');
}

const lcp =
audits['largest-contentful-paint']?.numericValue ?? null;

const cls =
audits['cumulative-layout-shift']?.numericValue ?? null;

const inp =
audits['interaction-to-next-paint']?.numericValue ??
audits['experimental-interaction-to-next-paint']?.numericValue ??
null;
    // CONTENT
    const content = $('body')
      .text()
      .replace(/\s+/g, ' ')
      .trim();

    const wordCount = content.split(' ').length;


    // SAVE TO SUPABASE

      // SAVE TO SUPABASE

const auditData = {
  user_id: auth.session.user.id,
  website,
  keyword,
  page_url: pageUrl,

  title,
  meta_description: metaDescription,

  h1,
  h2,

  images,
  links,

  internal_links: internalLinkCount,
  external_links: externalLinkCount,
  missing_alt_images: missingAltImages,

  internal_links_data: internalLinksData,
  external_links_data: externalLinksData,
  missing_alt_images_data: missingAltImagesData,
  images_data: imagesData,

  canonical_url: canonicalUrl,
  schema_present: schemaPresent,

  pagespeed_score: pagespeedScore,
  seo_score: seoScore,
  accessibility_score: accessibilityScore,

  lcp,
  cls,
  inp,

  word_count: wordCount,
  content: content.slice(0, 5000),
};


const { error: saveError } = await supabase.from('website_audits').insert(auditData);
if (saveError) throw new Error('Could not save the website audit.');

return NextResponse.json({
  success: true,

  title,
  metaDescription,

  h1,
  h2,

  images,
  links,

  internalLinks: internalLinkCount,
  externalLinks: externalLinkCount,

  missingAltImages,

  canonicalUrl,

  schemaPresent,

  pagespeedScore,
  seoScore,
  accessibilityScore,

  lcp,
  cls,
  inp,

  wordCount,

  content: content.slice(0, 5000),
});

} catch {

  return NextResponse.json(
    {
      success: false,
      error: 'Website audit failed. Check that the ranking URL is public and available.',
    },
    {
      status: 500,
    }
  );
}
}
