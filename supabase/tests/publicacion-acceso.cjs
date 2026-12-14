// Base local descartable vacía con publicacion-fixture y la migración del PR.
// PGHOST=/ruta/socket PGUSER=postgres PGDATABASE=etapa49901 node supabase/tests/publicacion-acceso.cjs
const assert = require("node:assert/strict");
const { Client } = require("pg");
assert(
  process.env.PGHOST?.startsWith("/") &&
    /^etapa4\d*$/.test(process.env.PGDATABASE),
);
const db = new Client(),
  a = new Client(),
  b = new Client();
const uid = (n) => String(n).padStart(32, "0");
const query = async (c, sql, args) => (await c.query(sql, args)).rows;
const setup = async (c, n) =>
  c.query("set role authenticated; set test.uid='" + uid(n) + "'");
async function access() {
  await db.query("begin");
  try {
    await db.query(`
      insert into fanfic_escritores(user_id) select id from profiles where id::text like '%1';
      insert into fanfic_historias(autor_id,titulo,visibilidad)
        select user_id,v,v from fanfic_escritores cross join unnest(array['borrador','pendiente','publicada','retirada']) v;
      insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado,moderado)
        select id,titulo||i,i,'Texto',case when i<3 then 'borrador' else 'publicado' end,i=4
        from fanfic_historias cross join generate_series(1,4) i;
    `);
    const visible = async (n, expected) => {
      await setup(db, n);
      const rows = await query(
        db,
        "select titulo from fanfic_capitulos order by titulo",
      );
      await db.query("reset role");
      assert.deepEqual(
        rows.map((r) => r.titulo),
        expected,
        "lector " + n + " obtuvo " + rows.map((r) => r.titulo),
      );
    };
    // Primero las políticas reales. Después, aislar la defensa de capítulos
    // ante un cambio futuro de visibilidad en la tabla padre.
    for (const relaxed of [false, true]) {
      if (relaxed)
        await db.query(
          "alter policy historias on fanfic_historias using (true)",
        );
      await visible(3, []);
      await visible(2, ["pendiente1", "pendiente2", "publicada3"]);
      await visible(1, [
        "borrador1",
        "borrador2",
        "pendiente1",
        "pendiente2",
        "publicada1",
        "publicada2",
        "publicada3",
      ]);
    }
    await db.query("savepoint visitante; set local role anon");
    await assert.rejects(db.query("select * from fanfic_capitulos"), {
      code: "42501",
    });
    await db.query("rollback to visitante");
    console.log(
      "OK autor, revisor, usuario común y anónimo. RLS de historias normal y ampliada.",
    );
  } finally {
    await db.query("rollback");
  }
}
async function locks() {
  const [{ id }] = await query(
    db,
    `
    with escritor as (insert into fanfic_escritores(user_id,habilitado) values($1,true) returning user_id)
    insert into fanfic_historias(autor_id,titulo,sinopsis,ficha,visibilidad)
    select user_id,'QA bloqueos','Prueba','{}','publicada' from escritor returning id`,
    [uid(1)],
  );
  const [{ id: cap }] = await query(
    db,
    `insert into fanfic_capitulos(historia_id,titulo,contenido,orden)
    values($1,'QA','Texto',1) returning id`,
    [id],
  );
  await setup(a, 1);
  await setup(b, 2);
  const schedule = () =>
    a.query(
      "select fanfic_gestion('programar',$1,1,$2,null,now()+interval '1 day')",
      [id, cap],
    );
  const restrict = () =>
    b.query("select fanfic_gestion('sancionar',p_autor=>$1,p_motivo=>'QA')", [
      uid(1),
    ]);
  const run = async () => (await query(db, "select fanfic_despachar() n"))[0].n;
  const blocked = async (observer, holder, waiter) => {
    const limit = Date.now() + 1500;
    do {
      if (
        (
          await query(observer, "select $1::int=any(pg_blocking_pids($2)) ok", [
            holder.processID,
            waiter.processID,
          ])
        )[0].ok
      )
        return;
      await new Promise((resolve) => setTimeout(resolve, 15));
    } while (Date.now() < limit);
    throw Error("No se observó el bloqueo esperado");
  };
  await b.query("begin");
  await restrict();
  const refused = assert.rejects(schedule(), /restringida/);
  await blocked(db, b, a);
  await b.query("commit");
  await refused;
  await b.query("select fanfic_gestion('revocar',p_autor=>$1)", [uid(1)]);
  await a.query("begin");
  await schedule();
  const waiting = restrict();
  await blocked(db, a, b);
  await a.query("commit");
  await waiting;
  assert.equal(
    (
      await query(db, "select programada from fanfic_historias where id=$1", [
        id,
      ])
    )[0].programada,
    null,
  );
  await b.query("select fanfic_gestion('revocar',p_autor=>$1)", [uid(1)]);
  await a.query(
    "select fanfic_gestion('programar',$1,3,$2,null,now()+interval '1 day')",
    [id, cap],
  );
  await db.query(
    "update fanfic_historias set programada=now()-interval '1 minute' where id=$1",
    [id],
  );
  await b.query("begin");
  await restrict();
  assert.equal(await run(), 0);
  await b.query("rollback");
  await a.query("begin");
  await a.query(
    "select fanfic_gestion('programar',$1,4,$2,null,now()+interval '1 day')",
    [id, cap],
  );
  assert.equal(await run(), 0);
  await a.query("rollback");
  await db.query("begin");
  assert.equal(await run(), 1);
  const last = restrict();
  await blocked(a, db, b);
  await db.query("commit");
  await last;
  assert.equal(await run(), 0);
  assert.deepEqual(
    await query(
      db,
      "select estado,bloqueado from fanfic_capitulos cross join fanfic_escritores",
    ),
    [{ estado: "publicado", bloqueado: true }],
  );
  console.log(
    "OK sanción y programación en ambos órdenes, SKIP LOCKED y ejecución antes de sanción",
  );
}
(async () => {
  for (const c of [db, a, b]) {
    await c.connect();
    await c.query("set statement_timeout='5s';set lock_timeout='3s'");
  }
  assert.deepEqual(await query(db, "select * from fanfic_escritores"), []);
  await access();
  if (!process.argv.includes("--solo-rls")) await locks();
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => Promise.all([db, a, b].map((c) => c.end())));
