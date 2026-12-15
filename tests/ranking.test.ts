import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID, randomBytes} from 'node:crypto';
import {OTHER_COUNTRIES, PREFERRED_COUNTRIES, regionsForCountry} from '../src/lib/locations';
import {matchesTarget, parseRankRequest, parseTarget} from '../src/lib/rank-input';
import {rankKeyword, validateKey, SearchError, serpApiLocation} from '../src/lib/serp';
import {runBatch} from '../src/lib/rank-batch';
import {encryptKey, decryptKey} from '../src/lib/key-encryption';
import {summarize, compareRankings} from '../src/lib/rank-analytics';
import type {Provider} from '../src/types';

const signal = new AbortController().signal;
const request = (extra = {}) => parseRankRequest({url:'example.com', keywords:'winter coat', provider:'serpapi',
  depth:100, country:'uk', location:'London, United Kingdom', device:'desktop', match:'domain',
  fallback:false, requestId:randomUUID(), ...extra});
const organic = (start: number, count: number) => Array.from({length:count}, (_, i) => ({link:`https://results.test/result/${i+start}`}));
const next = (offset: number) => ({serpapi_pagination:{next:`https://serpapi.com/search.json?start=${offset}`}});
const response = (body: unknown, status = 200, headers?: HeadersInit) => Response.json(body, {status, headers});
const noWait = async () => undefined;

test('normalizes keywords and enforces a bounded search', () => {
  assert.deepEqual(request({keywords:' winter   coat \r\n\n Winter Coat\n dress '}).keywords,['winter coat','dress']);
  assert.throws(() => request({keywords:'x'.repeat(201)}), /1–50/);
  assert.throws(() => request({provider:'serper',device:'mobile'}), /Mobile/);
  assert.throws(() => request({url:'https://user:pass@example.com'}), /website URL/);
});

test('resolves state, union territory, emirate, city and nationwide locations', () => {
  assert.deepEqual(PREFERRED_COUNTRIES, ['us', 'in', 'ae']);
  assert.equal(regionsForCountry('us').length, 51);
  assert.equal(regionsForCountry('in').length, 36);
  assert.equal(regionsForCountry('ae').length, 7);
  assert.ok(OTHER_COUNTRIES.some(({code}) => code === 'qa'));
  assert.ok(OTHER_COUNTRIES.some(({code}) => code === 'br'));
  assert.equal(request({country:'us', region:'Florida', city:''}).location, 'Florida, United States');
  assert.equal(request({country:'us', region:'Florida', city:'Miami, Florida, USA'}).location, 'Miami, Florida, United States');
  assert.equal(request({country:'in', region:'Delhi', city:'New Delhi'}).location, 'New Delhi, Delhi, India');
  assert.equal(request({country:'ae', region:'Dubai', city:''}).location, 'Dubai, United Arab Emirates');
  assert.equal(request({country:'ae', region:'Dubai', city:'Dubai'}).location, 'Dubai, Dubai, United Arab Emirates');
  const rak = request({country:'ae', region:'Ras Al Khaimah', city:'Ras Al-Khaimah'});
  assert.equal(serpApiLocation(rak.location), 'Ras Al-Khaimah,Ras al Khaimah,United Arab Emirates');
  assert.equal(request({country:'qa', region:'', city:'Doha'}).location, 'Doha, Qatar');
  assert.equal(request({country:'in', region:'', city:''}).location, '');
  assert.throws(() => request({country:'us', region:'Dubai'}), /selected country/);
  assert.throws(() => request({country:'ae', city:'a'.repeat(101)}), /up to 100 characters/);
});

test('reports a provider-rejected location without retrying it or switching providers', async () => {
  const locations: [string | null, string | null][] = [];
  const upstream: typeof fetch = async (input) => {
    const url = new URL(String(input));
    locations.push([url.searchParams.get('gl'), url.searchParams.get('location')]);
    return response({error:'Unsupported location'}, 503);
  };
  const scan = request({country:'ae', region:'Dubai', city:'Example District', keywords:'a\nb\nc', fallback:true});
  const rows = await runBatch(scan, {serpapi:'fixture-serpapi',serper:'fixture-serper'}, signal, () => {}, upstream);
  assert.deepEqual(locations, [['ae', 'Example District,Dubai,United Arab Emirates']]);
  assert.deepEqual(rows.map(({status}) => status), ['invalid_location','invalid_location','invalid_location']);
});

test('domain uses hostname boundaries and exact matching preserves path and query meaning', () => {
  const target = parseTarget('HTTP://WWW.Example.COM/store/~New/?z=2&a=1#anchor');
  assert.ok(matchesTarget('https://shop.example.com/', target, 'domain'));
  assert.ok(!matchesTarget('https://fakeexample.com/?next=example.com', target, 'domain'));
  assert.ok(!matchesTarget('https://example.com.other.test/', target, 'domain'));
  assert.ok(matchesTarget('https://example.com/store/%7eNew?a=1&z=2', target, 'exact'));
  assert.ok(!matchesTarget('https://example.com/store/~new?a=1&z=2', target, 'exact'));
  assert.ok(!matchesTarget('https://example.com/store/~New?a=1&z=3', target, 'exact'));
});

for (const provider of ['serper','serpapi'] as const) {
  test(`${provider} validates a valid key and reports an invalid key`, async () => {
    const fake: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      if (provider === 'serper') {
        assert.equal(url.href,'https://google.serper.dev/search');
        assert.equal(init?.method,'POST');
        assert.equal(new Headers(init.headers).get('x-api-key'),'valid-test-key');
        return response({organic: organic(1, 3)});
      }
      assert.equal(url.origin,'https://serpapi.com');
      assert.equal(url.pathname,'/search.json');
      assert.equal(init?.method,'GET');
      assert.equal(url.searchParams.get('api_key'),'valid-test-key');
      return response({organic_results: organic(1, 3)});
    };
    await validateKey(provider,'valid-test-key',signal,fake);
    let count = 0;
    await assert.rejects(validateKey(provider,'invalid-test-key',signal,async () => {
      count++;
      return response({error:'Invalid API key'}, 401);
    }), {code:'invalid_key'});
    assert.equal(count,1);
    await assert.rejects(validateKey(provider,'invalid-test-key',signal,async () => response({},503)), {code:'provider_error'});
  });
}

test('SerpApi follows documented pagination, preserves search settings and counts only organic entries', async () => {
  let calls = 0;
  const result = await rankKeyword('coat',request({device:'mobile'}),'serpapi','test-key',signal,async (input) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('gl'),'gb');
    assert.equal(url.searchParams.get('device'),'mobile');
    assert.equal(url.searchParams.get('location'),'London,United Kingdom');
    assert.equal(url.searchParams.has('num'),false);
    if (calls === 1) return response({ads:[{link:'https://example.com'}], organic_results:organic(1,10),...next(10)});
    assert.equal(url.searchParams.get('start'),'10');
    return response({organic_results:[...organic(11,2),{link:'https://example.com/coat'}]});
  });
  assert.equal(result.rank,13);
  assert.equal(result.page,2);
  assert.equal(result.positionOnPage,3);
  assert.equal(result.status,'found');
});

test('Serper follows numbered pages and sends country and location', async () => {
  const pages: number[] = [];
  const result = await rankKeyword('coat',request({provider:'serper',country:'in',region:'Telangana',city:'Hyderabad'}),'serper','test-key',signal,async (_, init) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.gl,'in');
    assert.equal(body.location,'Hyderabad, Telangana, India');
    pages.push(body.page);
    return response({organic:body.page===1 ? organic(1,10) : [{link:'https://www.example.com/'}]});
  });
  assert.deepEqual(pages,[1,2]);
  assert.equal(result.rank,11);
});

test('100-results depth stops immediately without an extra provider request', async () => {
  let calls = 0;
  const result = await rankKeyword('coat',request(),'serpapi','test-key',signal,async () => {
    calls++;
    return response({organic_results:organic(calls*10,10), ...next(calls*10)});
  });
  assert.equal(calls,10);
  assert.deepEqual([result.status,result.resultsChecked],['not_found',100]);
});

test('provider failure differs from a completed miss and partial retains the checked count', async () => {
  const miss = await rankKeyword('coat',request(),'serpapi','test-key',signal,
    async () => response({organic_results:organic(1,5)}));
  assert.deepEqual([miss.status,miss.resultsChecked],['not_found',5]);
  let calls = 0;
  const partial = await rankKeyword('coat',request(),'serpapi','test-key',signal,async () =>
    ++calls===1 ? response({organic_results:organic(1,4), ...next(4)}) :
      response({error:'Your account has run out of searches'},429),noWait);
  assert.deepEqual([partial.status,partial.reason,partial.resultsChecked,calls],['partial','credits_exhausted',4,2]);
  const invalid = await rankKeyword('coat',request(),'serpapi','test-key',signal,async () => response({error:'Invalid API key'},401));
  assert.equal(invalid.status,'invalid_key');
});

test('untrusted pagination does not forward credentials; malformed and repeated pages stay partial', async () => {
  let count = 0;
  const result = await rankKeyword('coat',request(),'serpapi','test-key',signal,async () => {
    count++;
    return response({organic_results:organic(1,3),serpapi_pagination:{next:'https://provider.invalid/search.json?start=3'}});
  });
  assert.equal(count,1);
  assert.equal(result.status,'partial');
  const repeat = await rankKeyword('coat',request({provider:'serper'}),'serper','test-key',signal,
    async () => response({organic:organic(1,10)}));
  assert.equal(repeat.status,'partial');
  assert.equal(repeat.resultsChecked,10);
});

test('bounded throttling backoff and explicit credit exhaustion', async () => {
  let pending = 0;
  const waitCalls: number[] = [];
  const rate = await rankKeyword('coat',request(),'serpapi','test-key',signal,async () => {
    pending++;
    return response({},429);
  },async (ms) => {waitCalls.push(ms);});
  assert.deepEqual([rate.status,pending,waitCalls],['rate_limited',2,[750]]);
  try {
    await validateKey('serper','test-key',signal,async () => response({message:'Not enough credits'},400));
    assert.fail('Credit error expected');
  } catch (error) { assert.equal((error as SearchError).code,'credits_exhausted'); }
});

test('timeouts are distinguished and ambiguous network failures are never retried', async () => {
  let calls = 0;
  const network = await rankKeyword('coat',request(),'serpapi','test-key',signal,async () => {
    calls++;
    throw new TypeError('network lost');
  });
  assert.equal(network.status,'provider_error');
  assert.equal(calls,1);
  test.mock.method(AbortSignal,'timeout',() => AbortSignal.abort(new DOMException('expired','TimeoutError')));
  try {
    const timeout = await rankKeyword('coat',request(),'serpapi','test-key',signal,async (_, init) => {
      init!.signal!.throwIfAborted();
      throw new Error('unexpected request');
    });
    assert.equal(timeout.status,'timeout');
  } finally { test.mock.restoreAll(); }
});

test('batch obeys provider selection, preserves per-keyword outcomes and uses fallback only by consent', async () => {
  const providers: Provider[] = [];
  const fake: typeof fetch = async (input) => {
    const url = new URL(String(input));
    const provider = url.hostname === 'serpapi.com' ? 'serpapi' : 'serper';
    providers.push(provider);
    if (provider === 'serper') return response({organic:[{link:'https://example.com/'}]});
    if (url.searchParams.get('q') === 'bad') return response({error:'Upstream unavailable'},400);
    return response({organic_results:[{link:'https://example.com/'}]});
  };
  const keys = {serpapi:'fixture-serpapi',serper:'fixture-serper'};
  const notifications: number[] = [];
  const initial = await runBatch(request({keywords:'good\nbad\nGOOD'}),keys,signal,(_, index) => notifications.push(index),fake);
  assert.deepEqual(initial.map((row) => row.status),['found','provider_error']);
  assert.deepEqual(providers,['serpapi','serpapi']);
  assert.equal(notifications.length,2);
  const fallback = await runBatch(request({keywords:'bad',fallback:true}),keys,signal,()=>{},fake);
  assert.deepEqual([fallback[0].provider,fallback[0].rank],['serper',1]);
  const cancelled = await runBatch(request({keywords:'first\nsecond'}),keys,AbortSignal.abort(),()=>{},fake);
  assert.ok(cancelled.every((row) => row.status === 'cancelled'));
});

test('keys are randomized and bound to the owner and provider', () => {
  process.env.RANKFINDER_KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  const cipher = encryptKey('owner-a','serper','secret-test-key');
  assert.notEqual(cipher,encryptKey('owner-a','serper','secret-test-key'));
  assert.ok(!cipher.includes('secret-test-key'));
  assert.equal(decryptKey('owner-a','serper',cipher),'secret-test-key');
  assert.throws(() => decryptKey('owner-b','serper',cipher));
  assert.throws(() => decryptKey('owner-a','serpapi',cipher));
});

test('analytics exclude failed and partial rows and compare like providers', () => {
  const row = (keyword: string, rank: number | null, status: 'found' | 'not_found' | 'partial' | 'invalid_key', provider: Provider='serpapi') =>
    ({keyword,rank,request_status:status,search_provider:provider});
  const current = [row('coat',5,'found'),row('hat',15,'found'),row('boots',null,'not_found'),
    row('jacket',null,'invalid_key'),row('shirt',null,'partial')];
  assert.deepEqual(summarize(current),{ranked:2,top10:1,top20:2,average:10,unranked:1,incomplete:2});
  assert.deepEqual(compareRankings(current,[row('Coat',8,'found'),row('hat',4,'found','serper'),
    row('jacket',1,'found')]),[{keyword:'coat',oldRank:8,newRank:5,change:3}]);
});
