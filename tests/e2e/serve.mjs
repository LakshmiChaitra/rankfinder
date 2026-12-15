// Local Supabase protocol fixture for browser tests. Uses PostgreSQL migrations and real RLS.
import {createServer} from 'node:http';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PGlite} from '@electric-sql/pglite';

const users = ['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222']
  .map((id, i) => ({id, email:`rankfinder-${i+1}@example.test`,role:'authenticated',aud:'authenticated',
    app_metadata:{},user_metadata:{},created_at:new Date().toISOString()}));
const fixtureKey = 'rankfinder-e2e-service-role';
const fixtureAuthPort = 4186;
const fixtureAppPort = 4185;
const origin = `http://127.0.0.1:${fixtureAppPort}`;
const jwt = (user) => {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${b64({alg:'HS256',typ:'JWT'})}.${b64({sub:user.id,role:user.role,exp:Math.floor(Date.now()/1000)+3600})}`;
  return body+'.'+createHmac('sha256','local-fixture-not-a-real-secret').update(body).digest('base64url');
};
const tokens = Object.fromEntries(users.map((user) => [jwt(user),user]));
const db = new PGlite();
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
`);
for(const user of users) await db.query('insert into auth.users values ($1)',[user.id]);
for(const file of ['20261214000000_rankfinder_base.sql','20261215000000_rankfinder_isolation.sql']) {
  await db.exec(await readFile(`supabase/migrations/${file}`, 'utf8'));
}

const routes = new Set(['scans','ranking_results','website_audits','rankfinder_provider_keys']);
const rpcs = {
  rankfinder_claim:['p_user','p_request','p_purpose'],
  rankfinder_release:['p_user','p_request','p_purpose'],
  rankfinder_save_scan:['p_user','p_request','p_website','p_target','p_country','p_location','p_device','p_provider','p_match','p_results'],
};
const ident = (key) => {
  if (!/^[a-z_]+$/i.test(key)) throw new Error('invalid fixture column');
  return `"${key}"`;
};
const body = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
};
const server = createServer(async (req,res) => {
  const send = (status,result) => {
    res.writeHead(status,{'Content-Type':'application/json'});
    res.end(JSON.stringify(result));
  };
  const url = new URL(req.url,`http://127.0.0.1:${fixtureAuthPort}`);
  const auth = req.headers.authorization?.replace(/^Bearer /i,'');
  const actor = tokens[auth];
  const service = auth === fixtureKey;
  try {
    if (url.pathname === '/auth/v1/token') {
      const data = await body(req);
      const user = users.find((item) => item.email === data.email);
      if (!user || data.password !== 'fixture-password') return send(400,{message:'Invalid credentials'});
      return send(200,{access_token:Object.keys(tokens).find((token) => tokens[token] === user),
        refresh_token:'fixture-refresh',token_type:'bearer',expires_in:3600,user});
    }
    if (url.pathname === '/auth/v1/user') return send(actor ? 200 : 401,actor ?? {message:'Unauthorized'});
    if (url.pathname === '/auth/v1/logout') return send(200,{});
    const rpc = url.pathname.split('/').at(-1);
    if (url.pathname.startsWith('/rest/v1/rpc/') && service && rpcs[rpc]) {
      const data = await body(req);
      const args = rpcs[rpc].map((key) => key === 'p_results' ? JSON.stringify(data[key]) : data[key]);
      const result = await db.query(`select public.${rpc}(${args.map((_,i)=>'$'+(i+1)).join(',')}) as value`,args);
      return send(200,result.rows[0].value);
    }
    const table = url.pathname.split('/').at(-1);
    if (!url.pathname.startsWith('/rest/v1/') || !routes.has(table) || !(service || actor)) {
      return send(404,{message:'Unknown fixture endpoint'});
    }
    const fields = (url.searchParams.get('select') || '*').split(',').map((key)=>key==='*'?'*':ident(key)).join(',');
    const filters = [];
    const args = [];
    for (const [key,value] of url.searchParams) {
      if (value.startsWith('eq.')) {
        args.push(value.slice(3));
        filters.push(`${ident(key)}=$${args.length}`);
      } else if (value.startsWith('in.(')) {
        const placeholders = value.slice(4,-1).split(',').map((item)=>{
          args.push(item.replace(/^"|"$/g,''));
          return '$'+args.length;
        });
        filters.push(`${ident(key)} IN (${placeholders.join(',')})`);
      }
    }
    const where = filters.length ? ' where '+filters.join(' and ') : '';
    if (req.method==='POST' && service && table==='rankfinder_provider_keys') {
      const data = await body(req);
      await db.query(`insert into rankfinder_provider_keys(user_id,provider,ciphertext,updated_at) values ($1,$2,$3,$4)
        on conflict(user_id,provider) do update set ciphertext=excluded.ciphertext,updated_at=excluded.updated_at`,
        [data.user_id,data.provider,data.ciphertext,data.updated_at]);
      return send(201,{});
    }
    if (req.method==='DELETE' && service && table==='rankfinder_provider_keys') {
      await db.query('delete from rankfinder_provider_keys'+where,args);
      return send(200,{});
    }
    const order = url.searchParams.get('order')?.split('.');
    const sql = `select ${fields} from ${ident(table)}${where}${
      order ? ' order by '+ident(order[0])+(order[1]==='desc'?' desc':' asc') : ''
    } limit ${Math.min(Number(url.searchParams.get('limit') || 1000),1000)}`;
    const result = service ? await db.query(sql,args) : await db.transaction(async (tx) => {
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor.id]);
      return tx.query(sql,args);
    });
    if (req.headers.accept?.includes('vnd.pgrst.object')) {
      return result.rows.length ? send(200,result.rows[0]) : send(406,{code:'PGRST116',details:'The result contains 0 rows',message:'No record'});
    }
    return send(200,result.rows);
  } catch (error) {
    console.error('Local fixture error',error.message);
    return send(500,{message:'Fixture failed'});
  }
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(fixtureAuthPort,'127.0.0.1',resolve);});
const preload = fileURLToPath(new URL('./upstream.cjs',import.meta.url));
const next = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(fixtureAppPort)],{
  stdio:'inherit',env:{...process.env,APP_ORIGIN:origin,
    SUPABASE_URL:`http://127.0.0.1:${fixtureAuthPort}`,SUPABASE_PUBLISHABLE_KEY:'rankfinder-e2e-publishable',
    SUPABASE_SERVICE_ROLE_KEY:fixtureKey,RANKFINDER_KEY_ENCRYPTION_KEY:Buffer.alloc(32,37).toString('base64'),
    NODE_OPTIONS:`--require "${preload}"`,NEXT_TELEMETRY_DISABLED:'1'}
});
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{next.kill(signal);server.close();});
next.on('exit',(code)=>{server.close();process.exit(code??0);});
