const { chromium } = require("playwright"),
  entorno = require("./navegador-local.cjs"),
  assert = require("node:assert/strict");
const raiz = "http://127.0.0.1:3456/";
const carpeta = "supabase/tests/capturas-publicacion";
async function main() {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    for (const ancho of process.argv[2]
      ? [+process.argv[2]]
      : [360, 390, 430, 1280]) {
      const ctx = await entorno(browser, 1, ancho),
        p = ctx.page;
      const errores = [];
      p.on("pageerror", (e) => errores.push(e.message));
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).first().click();
      const ir = (url) => p.goto(raiz + url);
      const ver = (s) => p.getByText(s, { exact: false }).first().waitFor();
      const modo = () => p.locator("html").getAttribute("data-theme");
      let tema;
      const foto = async (nombre) => {
        assert.equal(await modo(), tema);
        const medidas = await p.evaluate(() => [
          document.documentElement.scrollWidth,
          innerWidth,
        ]);
        assert(medidas[0] <= medidas[1], nombre + medidas);
        if ([390, 1280].includes(ancho)) {
          await p.screenshot({
            fullPage: !["publicar", "programada"].includes(nombre),
            path: carpeta + "/" + ancho + "-" + tema + "-" + nombre + ".jpg",
            quality: 78,
            animations: "disabled",
          });
        }
      };
      try {
        for (tema of ["light", "dark"]) {
          await ir("fanfiction.html");
          await ver("Lista actualizada.");
          if ((await modo()) !== tema) await p.click("#btn-tema");
          await p.reload();
          await ver("Lista actualizada.");
          await click("Publicar historia");
          await p.locator("dialog.ff4 select").waitFor();
          await foto("publicar");
          await click("Volver");
          await click("Reprogramar");
          await ver("Fecha y hora");
          await foto("programada");
          await click("Volver");
          await ir("admin.html#admin-ff");
          await ver("Aprobar");
          await foto("solicitudes");
          await click("Denuncias");
          await ver("Marcar revisada");
          await foto("denuncias");
          await click("Escritores");
          await ver("Revocar restricción");
          await foto("sanciones");
          await click("Programadas");
          await ver("La estación de las flores");
          await foto("panel");
          await click("Historial");
          await ver("Responsable ·");
          await ir("notificaciones.html");
          await ver("Se publicó tu contenido programado.");
          assert.deepEqual(errores, []);
          console.log(ancho, tema, "OK");
        }
        if (ancho === 390) {
          await ir("fanfiction.html");
          await ver("Lista actualizada.");
          p.setDefaultTimeout(18000);
          ctx.offline(true);
          await click("Actualizar lista");
          await ver("Revisá tu conexión");
          ctx.offline(false);
          ctx.expired(true);
          await click("Actualizar lista");
          await ver("Sesión finalizada");
        }
      } catch (e) {
        console.error((await p.locator("body").innerText()).slice(0, 900));
        throw e;
      }
      await p.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
