import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('PostgreSQL migration isolates history and audit data and makes saves idempotent', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      create table public.api_keys (id int, key_value text);
      grant select on public.api_keys to authenticated, anon;
    `);
    for (const file of ['20261214000000_rankfinder_base.sql','20261215000000_rankfinder_isolation.sql']) {
      await db.exec(await readFile(`supabase/migrations/${file}`,'utf8'));
    }
    const a = randomUUID(), b = randomUUID(), request = randomUUID();
    await db.query('insert into auth.users values ($1),($2)',[a,b]);
    await db.exec('insert into public.scans(website,country,device) values (\'legacy.example\',\'in\',\'desktop\')');
    await db.exec('set role service_role');
    assert.deepEqual((await db.query('select rankfinder_claim($1,$2,\'scan\') as allowed',[a,request])).rows,[{allowed:true}]);
    assert.deepEqual((await db.query('select rankfinder_claim($1,$2,\'scan\') as allowed',[a,randomUUID()])).rows,[{allowed:false}]);
    const args = [a,request,'example.com','https://example.com/','in','Delhi','desktop','serpapi','domain',
      JSON.stringify([{keyword:'test',provider:'serpapi',status:'found',rank:15,page:2,positionOnPage:5,resultsChecked:15},
        {keyword:'failed',provider:'serpapi',status:'credits_exhausted',rank:null,resultsChecked:0}])];
    const sql = 'select rankfinder_save_scan($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)';
    const saved = await db.query(sql,args);
    assert.deepEqual((await db.query(sql,args)).rows,saved.rows);
    await db.query('insert into rankfinder_provider_keys(user_id,provider,ciphertext) values ($1,\'serpapi\',\'encrypted-only\')',[a]);
    await db.query('insert into website_audits(user_id,website) values ($1,\'example.com\')',[a]);
    await db.query('select rankfinder_release($1,$2,\'scan\')',[a,request]);
    assert.deepEqual((await db.query('select rankfinder_claim($1,$2,\'scan\') as allowed',[a,request])).rows,[{allowed:false}]);

    await db.exec('reset role; set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);
    assert.deepEqual((await db.query('select website from scans')).rows,[{website:'example.com'}]);
    assert.deepEqual((await db.query('select rank,request_status from ranking_results order by keyword')).rows,
      [{rank:null,request_status:'credits_exhausted'},{rank:15,request_status:'found'}]);
    assert.equal((await db.query('select id from website_audits')).rows.length,1);
    await assert.rejects(db.query('select ciphertext from rankfinder_provider_keys'), /permission denied/);
    await assert.rejects(db.query('select key_value from api_keys'), /permission denied/);
    await assert.rejects(db.query('select rankfinder_release($1,$2,\'scan\')',[a,request]), /permission denied/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[b]);
    assert.equal((await db.query('select id from scans')).rows.length,0);
    assert.equal((await db.query('select id from ranking_results')).rows.length,0);
    assert.equal((await db.query('select id from website_audits')).rows.length,0);
    await db.exec('reset role; set role anon');
    await assert.rejects(db.query('select * from scans'), /permission denied/);
  } finally {
    await db.close();
  }
});
