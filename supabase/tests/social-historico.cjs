const {Client}=require("pg"),fs=require("fs"),cp=require("child_process");
(async()=>{
 const base=new Client({database:'postgres'});await base.connect();
 if(!(await base.query("select inet_server_addr() is null and current_setting('listen_addresses')='' safe")).rows[0].safe)throw Error();
 if(process.env.PGDATABASE!=='etapa45'||!/^\/tmp\/ff7\.[A-Za-z0-9]{8}$/.test(process.env.PGHOST)||process.env.DATABASE_URL)throw Error('Solo clúster local efímero');
 const files=fs.readdirSync('supabase/migrations').sort();
 for(const [db,n,t] of [['etapa1',5,'fanfic'],['etapa2',6,'fichas-db'],['etapa3',7,'capitulos-db'],['etapa3',7,'capitulos-orden --instalada'],['etapa401',8,'publicacion-db'],['etapa402',8,'publicacion-acceso']]){
 if(t.startsWith('capitulos-orden'))await base.query('alter database etapa3 rename to etapa3editor');
 await base.query("create database "+db);
 const c=new Client({database:db});await c.connect();
 const fixture=fs.readFileSync('supabase/tests/catalogo-ci.sql','utf8').split('create schema auth;')[1].split('\\ir')[0];
 await c.query('create schema auth;'+fixture);
 for(let i=0;i<n;i++){
 if(i===7)await c.query(fs.readFileSync('supabase/tests/publicacion-fixture.sql','utf8'));
 await c.query(fs.readFileSync('supabase/migrations/'+files[i],'utf8'));
 }
 await c.end();
 const [file,...args]=t.split(' ');
 const status=cp.spawnSync('node',['supabase/tests/'+file+'.cjs',...args],{env:{...process.env,PGDATABASE:db},stdio:'inherit',timeout:90000}).status;
 if(status!==0)throw Error(t+' falló: '+status);
 console.log(t,'OK');
 } await base.end();
})().catch(e=>{console.error(e);process.exit(1)});
