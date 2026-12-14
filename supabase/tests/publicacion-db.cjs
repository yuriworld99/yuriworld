const assert = require("node:assert/strict"),
  { Client } = require("pg");
assert(
  process.env.PGHOST?.startsWith("/") &&
    /^etapa4\d*$/.test(process.env.PGDATABASE),
);
const clients = [new Client(), new Client(), new Client(), new Client()];
const [db, a, b, x] = clients,
  uid = (n) => String(n).padStart(32, "0");
const scalar = async (client, q, args = []) =>
  (await client.query("select (select " + q + ") as r", args)).rows[0]?.r;
const deny = (p, re) => assert.rejects(p, re);
const ficha = {
  idioma: "Español",
  formato: "Serie",
  estado: "en_curso",
  edad: "16+",
  canon: "Fiel",
  fandom: "Sailor Moon",
  otros: "",
  personajes: "Ana, Eva",
  parejas: "Ana y Eva",
  crossover: false,
  au: false,
  derivada: true,
  relacion: "Romántica",
  generos: "Drama",
  etiquetas: "",
  avisos: "Duelo",
};
const create = async (titulo) => {
  const h = await scalar(
    a,
    "fanfic_ficha('crear',null,null,$1,'Ana y Eva se reencuentran en la costa.',true,$2)",
    [titulo, ficha],
  );
  const c = await add(h, 1);
  return [h, c];
};
const add = async (h, v) =>
  (
    await scalar(
      a,
      "fanfic_capitulo('agregar',$1,$2,null,'La carta',$3,true)",
      [
        h,
        v,
        {
          tipo: "Capítulo",
          volumen: "",
          parte: "",
          inicio: "",
          fin: "",
          ops: [{ insert: "Ana y Eva caminaron hacia el faro.\n" }],
        },
      ],
    )
  ).id;
const op = (
  who,
  act,
  h = null,
  v = null,
  c = null,
  date = null,
  m = null,
  d = null,
) =>
  scalar(who, "fanfic_gestion($1,$2,$3,$4,$5,$6,$7,null,$8)", [
    act,
    h,
    v,
    c,
    uid(1),
    date,
    m,
    d,
  ]);
const restrict = () =>
  op(b, "sancionar", null, null, null, null, "Spam reiterado");
const date = new Date(Date.now() + 86400000);
const due = (h) =>
  db.query(
    "update fanfic_historias set programada=now()-interval '1 minute' where id=$1",
    [h],
  );
const run = (c) => scalar(c, "fanfic_despachar()");
const panel = (s) => scalar(b, "count(*)::int from fanfic_panel($1)", [s]);
async function main() {
  for (const [i, cl] of clients.entries()) {
    await cl.connect();
    await cl.query("set statement_timeout='5s'");
    if (i)
      await cl.query("set role authenticated; set test.uid='" + uid(i) + "'");
  }
  await deny(run(a), /permission/);
  await deny(scalar(x, "fanfic_panel('registro')"), /Acceso/);
  await deny(a.query("delete from fanfic_bitacora"), /permission/);
  await deny(
    a.query(
      "insert into denuncias(tipo,motivo,objeto_id) values('fanfic_historia','spam',gen_random_uuid())",
    ),
    /security/,
  );
  await x.query(
    "insert into denuncias(tipo,motivo,objeto_id) values('publicacion','spam',gen_random_uuid())",
  );
  await db.query(
    "insert into notificaciones(tipo,actor_id,destinatario_id) select 'seguidor',id,id from profiles",
  );
  const [h, c] = await create("Las luces del puerto");
  await deny(op(a, "programar", h, 2, null, date), /restringida/);
  await deny(op(b, "revision", h, 2), /Acceso/);
  await deny(op(x, "aprobar", h, 2), /Acceso/);
  await op(a, "revision", h, 2);
  await deny(op(a, "revision", h, 3), /elegible/);
  await deny(op(b, "rechazar", h, 3), /motivo/);
  await op(b, "rechazar", h, 3, null, null, "Revisá los avisos");
  await op(a, "revision", h, 4);
  await op(b, "corregir", h, 5, null, null, "Completá la ficha");
  await op(a, "revision", h, 6);
  await b.query("begin");
  await op(b, "aprobar", h, 7);
  const competing = deny(
    op(a, "rechazar", h, 7, null, null, "Tarde"),
    /desactualizada/,
  );
  await b.query("commit");
  await competing;
  console.log(
    "OK permisos, revisión, corrección, rechazo, aprobación concurrente",
  );
  const report = await op(b, "denunciar", h, 8, null, null, "plagio");
  await deny(op(b, "denunciar", h, 8, null, null, "spam"), /Ya denunciaste/);
  await op(b, "denunciar", h, 8, c, null, "avisos");
  assert.equal(await panel("denuncias"), 2);
  assert.equal(
    await scalar(a, "count(*)::int from denuncias where tipo like 'fanfic%'"),
    0,
  );
  await op(b, "revisada", null, null, null, null, null, report);
  await deny(
    op(b, "descartada", null, null, null, null, null, report),
    /resuelta/,
  );
  const [h2, c2] = await create("Invierno en Kioto");
  await deny(op(a, "programar", h2, 2, null, new Date(0)), /futura/);
  await op(a, "programar", h2, 2, null, date);
  await op(a, "programar", h2, 3, null, "2040-01-02T10:00:00-03:00");
  assert.equal(
    await scalar(
      db,
      "programada='2040-01-02 13:00Z' from fanfic_historias where id=$1",
      [h2],
    ),
    true,
  );
  await op(a, "cancelar", h2, 4);
  await a.query("begin");
  await op(a, "publicar", h2, 5);
  await x.query("set test.uid='"+uid(1)+"'");
  const doble=deny(op(x, "publicar", h2, 5), /desactualizada/);
  await a.query("commit");
  await doble;
  const cap = await add(h2, 6);
  await op(a, "programar", h2, 7, cap, date);
  await due(h2);
  await b.query("begin");
  await restrict();
  assert.equal(await run(db), 0);
  await b.query("commit");
  await deny(op(a, "publicar_capitulo", h2, 9, cap), /restringida/);
  const [h3] = await create("La estación de las flores");
  await op(b, "revocar");
  await op(a, "programar", h2, 9, cap, date);
  await due(h2);
  await x.query("reset role;begin");
  assert.equal(await run(x), 1);
  assert.equal(await run(db), 0);
  await x.query("commit");
  assert.equal(await run(db), 0);
  await op(a, "recuperar", h2, 11, cap);
  await op(a, "publicar_capitulo", h2, 12, cap);
  await op(b, "retirar", h2, 13, cap, null, "Clasificación");
  await deny(op(a, "recuperar", h2, 14), /administrativa/);
  await op(b, "retirar", h2, 14, null, null, "Contenido");
  await deny(op(a, "programar", h2, 15, null, date), /retirada/);
  await op(a, "programar", h3, 2, null, date);
  await add(h3, 3);
  await due(h3);
  assert.equal(await run(db), 1);
  assert.match(
    await scalar(db, "error_programa from fanfic_historias where id=$1", [h3]),
    /desactualizada/,
  );
  await op(a, "programar", h3, 5, null, date);
  await due(h3);
  assert.equal(await run(db), 1);
  await op(a, "recuperar", h3, 7);
  await deny(
    db.query("update notificaciones set tipo='ff_error' where tipo='seguidor'"),
    /protegido/,
  );
  await db.query("update notificaciones set leida=true where tipo='ff_error'");
  const tipos = await scalar(
    a,
    "count(distinct tipo)::int from notificaciones where tipo like 'ff_%'",
  );
  assert.equal(tipos, 8);
  assert.equal(
    await scalar(b, "count(*)::int from notificaciones where tipo like 'ff_%'"),
    0,
  );
  assert.equal(
    await scalar(
      db,
      "count(*)::int from notificaciones where tipo='ff_programada'",
    ),
    2,
  );
  console.log(
    "OK denuncias, avisos, UTC, cola, concurrencia, sanciones, retirada y recuperación",
  );
  await op(a, "programar", h3, 8, null, date);
  for (const s of ["registro", "cola", "escritores", "revision"])
    assert(await panel(s));
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => Promise.all(clients.map((c) => c.end())));
