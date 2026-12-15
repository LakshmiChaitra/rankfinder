import 'server-only';
import { lookup } from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import ipaddr from 'ipaddr.js';

export async function fetchPublicHtml(value: string, signal: AbortSignal): Promise<string> {
  let url = new URL(value);
  for (let redirects = 0; redirects < 4; redirects++) {
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) {
      throw new Error('Use a public HTTP or HTTPS website on its normal port.');
    }
    const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ''), {all: true});
    if (!addresses.length || addresses.some(({address}) => ipaddr.process(address).range() !== 'unicast')) {
      throw new Error('The audit requires a public website.');
    }
    signal.throwIfAborted();
    const {address, family} = addresses[0];
    const client = url.protocol === 'https:' ? https : http;
    const result = await new Promise<{html?: string; redirect?: string}>((resolve, reject) => {
      const upstream = client.get(url, {
        signal, family, headers: {Accept: 'text/html,application/xhtml+xml'},
        // Keep the original Host/SNI and bind the TCP connection to the checked public address.
        lookup: (_hostname, _options, callback) => callback(null, address, family),
      }, (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0) && response.headers.location) {
          response.destroy();
          resolve({redirect: response.headers.location});
          return;
        }
        if ((response.statusCode ?? 500) >= 400 || !/\b(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers['content-type'] ?? '')) {
          response.destroy();
          reject(new Error('The website did not return a readable web page.'));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        response.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > 2_000_000) response.destroy(new Error('The web page is too large to audit.'));
          else chunks.push(chunk);
        });
        response.once('error', reject);
        response.once('end', () => resolve({html: Buffer.concat(chunks).toString('utf8')}));
      });
      upstream.once('error', reject);
    });
    if (result.html !== undefined) return result.html;
    url = new URL(result.redirect!, url);
  }
  throw new Error('The website redirected too many times.');
}
