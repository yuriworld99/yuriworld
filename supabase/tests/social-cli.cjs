// Exclusivo del clúster efímero creado por social-local.sh --cli.
const assert=require('node:assert/strict');
const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {Client}=require('pg');
const tmp=process.env.PGHOST;
assert(/^\/tmp\/ff7\.[A-Za-z0-9]{8}$/.test(tmp)&&!process.env.DATABASE_URL&&process.env.PGDATABASE==='etapa45');
const cwd=tmp+'/proyecto', dir=cwd+'/supabase/migrations/';
const social='20261216010000_fanfic_social.sql';
const history=[["20261213115737","fanfiction_base_privada","89a31752a825b4ab76ba327d4674d7b82c0249809f54c66189ccce8d179f8135"],
  ["20261213115822","fanfiction_permisos_administrativos","e9e3fa9bf064aea00f9c33b704f0b9e0689f1ac6f90cfabe5dbd7149459496c5"],
  ["20261213120118","fanfiction_borradores_piloto","e5f88f281a9870529ed302d87ca59c823778bc43937337fdc11ed10051e3a0aa"],
  ["20261213120323","fanfiction_aprobacion_piloto","6dab7820163adc165b0c3079ddacfa68efc933808b41d3471c6238a0be794b08"],
  ["20261213234418","fanfic_etapa_uno","0306f6c04ebc712ec53c82ce9768715e690047d6820c3404e300c10dfaa36991"],
  ["20261214074639","fanfic_fichas","d8e217733b65d3e9a533bbe7a61041a86f6a9ac9fa28f55da1accf7d4033e9ab"],
  ["20261214085955","fanfic_capitulos","b7bb28b095f2e95681bfcbd039a34d81733bebdbde037bf9c8b078f27882f95c"],
  ["20261214220410","fanfic_publicacion","ff20aae48a13b7523b9b0dd8c8fd127797ae5a7b142e8a875cfe2e856fa04bda"],
  ["20261215210008","fanfic_catalogo","0f68aa592e8de113e22018693a50187414571848fa333d76fdf9acd3a1536f6a"],
  ["20261215230505","fanfic_lector","12b62c97658d5f278c174e0e1b0e09165bf2a01dc355537738782e3201b0ca23"]];
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
async function prepare(){
 const {setup,q,db}=require('./social.cjs');
 await setup();
 await q('rollback to anterior');
 await q(`create schema supabase_migrations;
 create table supabase_migrations.schema_migrations(version text primary key,name text,statements text[]);
 insert into denuncias(denunciante_id,tipo,objeto_id,motivo) select id,'perfil',id,'spam' from profiles limit 1;
 insert into notificaciones(destinatario_id,actor_id,tipo) select a.id,b.id,'seguidor' from profiles a,profiles b where a.id<>b.id limit 1;`);
 fs.mkdirSync(dir,{recursive:true});
 const src='supabase/migrations/', files=fs.readdirSync(src);
 for(const [version,name,hash] of history){
  const matches=files.filter(f=>f.slice(15)===name+'.sql');
  assert.equal(matches.length,1);
  const sql=fs.readFileSync(src+matches[0]);
  assert.equal(sha(sql),hash);
  fs.writeFileSync(dir+version+'_'+name+'.sql',sql);
  await q('insert into supabase_migrations.schema_migrations values($1,$2,array[$3::text])',[version,name,sql.toString()]);
 }
 const sql=fs.readFileSync(src+social);
 assert.equal(sha(sql),'773c268d04be9c3932023e90a84d38b0349b4bb521fabc0787fab7431e0818f3');
 fs.writeFileSync(dir+social,sql);
 await q('commit');
 await db.end();
}
function cli(name,dry=false,expected=null){
 const url='postgresql://postgres:'+process.env.LABPASS+'@127.0.0.1:57432/'+name+'?sslmode=disable';
 const now=Date.now();
 const r=spawnSync('supabase',['db','push','--skip-vault','--yes','--remote='+url,...(dry?['--dry-run']:[])],
  {cwd,encoding:'utf8',timeout:55000,env:{HOME:tmp,PATH:process.env.PATH,SUPABASE_TELEMETRY_DISABLED:'1'}});
 const out=(r.stderr+r.stdout).replaceAll(process.env.LABPASS,'***');
 assert.equal(r.status,expected?1:0,out.slice(-800));
 if(expected)assert.match(out,expected);
 if(dry)assert.deepEqual(out.match(/\d{14}_\w+\.sql/g),[social]);
 return Date.now()-now;
}
const cases={
 normal:null,
 inicio:/FF7_inicio/,
 objetos:/FF7_objetos/,
 antes:/FF7_antes/,
 registro:/23514/,
 diferido:/FF7_diferido/,
 bloqueo:/55P03|lock timeout/,
 sentencia:/57014|statement timeout/
};
async function run(){
 assert(/^[a-f0-9]{40}$/.test(process.env.LABPASS));
 const root=new Client({database:'postgres'});await root.connect();
 assert((await root.query("select current_setting('listen_addresses')='127.0.0.1' and current_setting('data_directory')=$1 ok",[tmp+'/db'])).rows[0].ok);
 for(const [mode,expected] of Object.entries(cases)){
  const name='ff7'+mode;
  await root.query('create database '+name+' template etapa45');
  const c=new Client({database:name});await c.connect();
  const q=(s,a)=>c.query(s,a);
  // El observador comprueba SET LOCAL y el mismo xid desde el primer DDL hasta el INSERT.
  await q(`create schema ensayo;
   create table ensayo.traza(etapa text,x xid8 default pg_current_xact_id());
   create table ensayo.config(modo text);
   create function ensayo.verificar(p text) returns void language plpgsql as $$
   begin
    if current_setting('lock_timeout')<>'3s' or current_setting('statement_timeout')<>'30s'
    then raise exception 'límites incorrectos';end if;
    insert into ensayo.traza(etapa) values(p);
   end$$;
   create function ensayo.ddl() returns event_trigger language plpgsql as $$
   declare m text:=(select modo from ensayo.config);
   begin
    if tg_tag='CREATE TABLE' and current_query() ilike '%public.fanfic_entregas(%' then
     perform ensayo.verificar('inicio');
     if m='inicio' then raise exception 'FF7_inicio';end if;
    elsif tg_tag='CREATE INDEX' and current_query() ilike '%ff7_hilo%' then
     perform ensayo.verificar('objetos');
     if m='objetos' then raise exception 'FF7_objetos';end if;
     if m='sentencia' then perform pg_sleep(35);end if;
    elsif tg_tag='GRANT' and current_query() ilike '%function public.fanfic_social to authenticated%' then
     perform ensayo.verificar('antes');
     if m='antes' then raise exception 'FF7_antes';end if;
    end if;
   end$$;
   create function ensayo.registro() returns trigger language plpgsql as $$
   begin perform ensayo.verificar('registro');return new;end$$;
   create function ensayo.fin() returns trigger language plpgsql as $$
   begin if (select modo from ensayo.config)='diferido' then raise exception 'FF7_diferido';end if;return new;end$$;
   create trigger registro before insert on supabase_migrations.schema_migrations for each row execute function ensayo.registro();
   create constraint trigger fin after insert on supabase_migrations.schema_migrations deferrable initially deferred for each row execute function ensayo.fin();
   create event trigger ff7_observar on ddl_command_end execute function ensayo.ddl();`);
  await q('insert into ensayo.config values($1)',[mode]);
  if(mode==='registro')await q("alter table supabase_migrations.schema_migrations add constraint denegar check(version<>'20261216010000')");
  const snapshot=async()=> (await q(`select
   (select jsonb_agg(to_jsonb(t) order by version) from supabase_migrations.schema_migrations t where version<>'20261216010000') previas,
   (select jsonb_agg(to_jsonb(t)-'ff_objeto'-'ff_historia'-'ff_capitulo' order by id) from notificaciones t) avisos,
   (select jsonb_agg(t order by id) from denuncias t) denuncias,
   (select jsonb_agg(t order by id) from fanfic_capitulos t) capitulos,
   (select jsonb_agg(t order by id) from profiles t) perfiles,
   (select jsonb_agg(t order by id) from fanfic_historias t) historias`)).rows[0];
  const structure=async()=> (await q(`select
   (select jsonb_agg(t order by tablename,policyname) from pg_policies t where schemaname='public') policies,
   (select jsonb_agg(indexdef order by indexname) from pg_indexes where schemaname='public') indexes,
   (select jsonb_agg(pg_get_functiondef(oid) order by oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f') funcs,
   (select jsonb_agg(pg_get_triggerdef(oid) order by oid) from pg_trigger where not tgisinternal) triggers,
   (select jsonb_agg(pg_get_constraintdef(oid) order by oid) from pg_constraint where connamespace='public'::regnamespace) checks,
   (select jsonb_agg(array[relname,relacl::text,relrowsecurity::text] order by relname) from pg_class where relnamespace='public'::regnamespace) relations,
   (select jsonb_agg(array[table_name,column_name,udt_name] order by table_name,ordinal_position) from information_schema.columns where table_schema='public') cols`)).rows[0];
  const before=await snapshot(),schema=await structure();
  assert.equal(before.previas.length,10);
  cli(name,true);
  if(expected){
   if(mode==='bloqueo')await q('begin;lock table fanfic_capitulos in access exclusive mode');
   const elapsed=cli(name,false,expected);
   if(mode==='bloqueo')await q('rollback');
   if(mode==='bloqueo'||mode==='sentencia')assert(elapsed>=(mode==='bloqueo'?2900:29900));
   assert.equal((await q('select from supabase_migrations.schema_migrations')).rowCount,10);
   assert.equal((await q('select from ensayo.traza')).rowCount,0);
   assert.deepEqual(await structure(),schema);
   assert.deepEqual(await snapshot(),before);
   console.log(mode,'rollback OK',elapsed,'ms');
   await q("update ensayo.config set modo='normal'");
   if(mode==='registro')await q('alter table supabase_migrations.schema_migrations drop constraint denegar');
  }
  cli(name);
  const after=await structure();
  cli(name);
  assert.deepEqual(await structure(),after);
  assert.deepEqual(await snapshot(),before);
  const trace=(await q('select etapa,x::text from ensayo.traza')).rows;
  assert.deepEqual(trace.map(t=>t.etapa).sort(),['antes','inicio','objetos','registro']);
  assert.equal(new Set(trace.map(t=>t.x)).size,1);
  assert.equal((await q("select from pg_tables where schemaname='public' and tablename like 'fanfic_%' and rowsecurity")).rowCount,14);
  assert.equal((await q('select from supabase_migrations.schema_migrations')).rowCount,11);
  assert.equal((await q("select from supabase_migrations.schema_migrations where version='20261216010000' and name='fanfic_social' and cardinality(statements)=45")).rowCount,1);
  console.log(mode,'OK xid',trace[0].x,'3s/30s, 14 tablas, 11 versiones, sin duplicados');
  await c.end();
 }
 await root.end();
}
(process.argv[2]==='prepare'?prepare():run()).catch(e=>{console.error(e.message.slice(0,900),e.stack.split('\n').filter(l=>l.includes('social-cli.cjs:')).slice(-2));process.exit(1)});
