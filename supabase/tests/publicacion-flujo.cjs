const { chromium } = require("playwright"),
  entorno = require("./navegador-local.cjs"),
  assert = require("node:assert/strict");
async function flujo() {
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
  });
  try {
    const { page: p } = await entorno(browser, 1, 390);
    const ir = (url) => p.goto("http://127.0.0.1:3456/" + url);
    const click = (name, root = p) =>
      root.getByRole("button", { name, exact: true }).first().click();
    const ver = (s) => p.getByText(s, { exact: false }).first().waitFor();
    const dialog = p.locator("dialog.ff4");
    if (!process.argv.includes("--continuar")) {
      await ir("fanfiction.html");
      await click("Publicar historia");
      await dialog.locator("summary").click();
      await ver("Eva y Ana vuelven al mar");
      await dialog.locator("select").selectOption("luego");
      await dialog.locator("input").fill("2000-01-01T12:00");
      await click("Confirmar · Programar");
      await ver("futuras válidas");
      await dialog.locator("input").fill("2040-01-01T12:00");
      await click("Confirmar · Programar");
      const card = p.locator("article").filter({ hasText: "El último verano" });
      await click("Cancelar programación", card);
      await click("Confirmar · Cancelar programación");
      await click("Publicar historia", card);
      await click("Confirmar · Publicar historia");
      await card.getByText("Volver a borrador").first().waitFor();
      await ir("admin.html#admin-ff");
      await ver("Pedir correcciones");
      await p.locator("#admin-ff a").first().click();
      await p.locator("#vista[open]").waitFor();
      await p.locator("#vista button").click();
      await p.locator("article").filter({hasText:"El jardín de las mareas"}).locator("summary").first().click();
      await ver("Una historia de amor entre dos mujeres.");
      await ir("admin.html#admin-ff");
      await click("Pedir correcciones");
      await dialog.locator("input").fill("Revisá las advertencias");
      await click("Confirmar · Pedir correcciones");
      await ver("No hay resultados");
      await click("Denuncias");
      await click("Descartar", p.locator("#admin-ff"));
      await click("Confirmar · Descartar");
      await ver("No hay resultados");
      await click("Escritores");
      await click("Revocar restricción");
      await click("Confirmar · Revocar restricción");
      await ver("No hay resultados");
    }
    const { page: t } = await entorno(browser, 2, 1280);
    await t.goto("http://127.0.0.1:3456/fanfiction.html");
    await t
      .getByText(/Revisá las advertencias/)
      .first()
      .waitFor();
    await t.click("#filtros summary");
    await t.selectOption("#alcance", "todas");
    await click("Denunciar historia", t);
    await t.locator("dialog.ff4 select").selectOption("edad");
    await click("Confirmar · Enviar denuncia", t);
    await t.getByText(/Denuncia enviada/).waitFor();
    const { page: u } = await entorno(browser, 3, 360);
    await u.goto("http://127.0.0.1:3456/admin.html");
    await u.getByText(/solo para administradores/).waitFor();
    assert(!(await u.locator("#admin-ff").isVisible()));
    console.log(
      "OK flujo UI, fecha inválida, programación, cancelación, publicación, corrección, descarte, revocación, denuncia y cuenta común",
    );
  } finally {
    await browser.close();
  }
}
flujo().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
