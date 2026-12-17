const { SP, FX, log, assert, until, run, start, finish } = require('./lib.cjs');
run(async () => {
  const session = await start({ context: { permissions: ['clipboard-read', 'clipboard-write'] } });
  const { browser, ctx, page, errors, dialogs } = session;
  const visible = (sel) => page.isVisible(sel);
  const scans = () => page.evaluate(() => JSON.parse(localStorage.getItem('testoqr.scans') || '[]'));
  const home = () => page.waitForSelector('#view-home:not([hidden])');
  const scanFile = async (file) => {
    await page.click('#btn-quick-scan');
    await page.setInputFiles('#in-file', `${FX}/${file}`);
    await page.waitForSelector('#view-measure:not([hidden])');
  };
  const list = async () => {
    await page.click('#btn-quick-list');
    await page.waitForSelector('#view-quick:not([hidden])');
    return page.$$eval('#history > li', (l) => l.map((x) => x.innerText.replace(/\n/g, ' | ')));
  };

  // 1) una scansione rapida da file: c'è la scheda della nota (e non quella dell'etichetta)
  await scanFile('t400.json.gz');
  assert((await visible('#m-scan-note-card')) && !(await visible('#m-label-card')), 'scheda nota sì, etichetta no');
  assert((await page.inputValue('#m-scan-note')) === '', 'nota vuota all\'inizio');
  assert((await scans())[0].note === undefined, 'nessuna nota salvata');
  await page.screenshot({ path: `${SP}/shots5/30-quick-note-empty.png`, fullPage: true });

  // 2) scrivo la nota, su due righe: si salva da sola, e "Copia testo" la mette in fondo
  await page.fill('#m-scan-note', 'Caldaia del signor Rossi\nvia Roma, dopo la pulizia');
  await until(async () => (await scans())[0]?.note === 'Caldaia del signor Rossi\nvia Roma, dopo la pulizia', 8000);
  log('nota salvata ->', JSON.stringify((await scans())[0].note));
  await page.click('#btn-copy');
  await until(async () => /Nota:/.test(await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')), 8000);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  log('testo copiato ->', JSON.stringify(copied.split('\n').slice(-3)));
  assert(copied.endsWith('\n\nNota: Caldaia del signor Rossi\nvia Roma, dopo la pulizia'), 'la nota è in fondo al testo copiato');
  assert(/ΔP|P /.test(copied), 'e i valori ci sono ancora');
  await page.screenshot({ path: `${SP}/shots5/31-quick-note.png`, fullPage: true });

  // 3) nell'elenco compare la prima riga della nota
  await page.click('#m-back');
  await home();
  let rows = await list();
  log('elenco ->', JSON.stringify(rows));
  assert(rows.length === 1 && rows[0].includes('Caldaia del signor Rossi') && !rows[0].includes('via Roma'), 'solo la prima riga della nota nell\'elenco');
  await page.screenshot({ path: `${SP}/shots5/32-quick-list-note.png`, fullPage: true });

  // 4) riaprendo (anche dopo il ricaricamento) la nota è lì
  await page.click('#history li button');
  await page.waitForSelector('#view-measure:not([hidden])');
  assert((await page.inputValue('#m-scan-note')) === 'Caldaia del signor Rossi\nvia Roma, dopo la pulizia', 'nota nel campo');
  await page.reload();
  await home();
  await list();
  await page.click('#history li button');
  await page.waitForSelector('#view-measure:not([hidden])');
  assert((await page.inputValue('#m-scan-note')).startsWith('Caldaia del signor Rossi'), 'la nota resta dopo il ricaricamento');
  await page.click('#m-back'); // dall'elenco si era entrati: si torna all'elenco
  await page.waitForSelector('#view-quick:not([hidden])');
  await page.click('#q-back');
  await home();

  // 5) rileggere lo stesso file: una sola voce, la nota resta; un altro file parte senza nota
  await scanFile('t400.json.gz');
  assert((await page.inputValue('#m-scan-note')).startsWith('Caldaia del signor Rossi'), 'stesso QR: la nota è conservata');
  await page.click('#m-back');
  await home();
  await scanFile('sample-10389.json.gz');
  assert((await page.inputValue('#m-scan-note')) === '', 'un altro QR parte senza nota');
  await page.fill('#m-scan-note', 'x'.repeat(300));
  await page.click('#m-back'); // uscendo subito, prima del salvataggio ritardato: si salva lo stesso
  await home();
  const saved = await scans();
  log('voci ->', JSON.stringify(saved.map((s) => [s.id.slice(0, 8), (s.note || '').length])));
  assert(saved.length === 2 && saved[0].note === 'x'.repeat(300) && saved[1].note.startsWith('Caldaia'), 'due voci, ognuna con la sua nota; salvata anche uscendo subito');

  // 6) svuotare il campo toglie la nota dall'archivio
  await list();
  await page.click('#history li:nth-child(1) button');
  await page.waitForSelector('#view-measure:not([hidden])');
  await page.fill('#m-scan-note', '   ');
  await page.click('#m-back');
  await page.waitForSelector('#view-quick:not([hidden])');
  assert(!('note' in (await scans())[0]), 'nota vuota: il campo sparisce');
  rows = await page.$$eval('#history > li', (l) => l.map((x) => x.innerText));
  assert(rows.length === 2 && !/xxx/.test(rows[0]), 'e non compare più nell\'elenco');
  await page.click('#q-back');
  await home();

  // 7) dentro un rapporto la scheda nota non c'è, e il rapporto non porta la nota della scansione
  await page.click('#btn-new');
  await page.waitForSelector('#view-editor:not([hidden])');
  await page.fill('#c-name', 'Cliente della prova');
  await page.click('#e-measure-add');
  await page.setInputFiles('#in-file', `${FX}/t400.json.gz`);
  await page.waitForSelector('#view-measure:not([hidden])');
  assert((await visible('#m-label-card')) && !(await visible('#m-scan-note-card')), 'in un rapporto: etichetta sì, nota no');
  await page.click('#btn-copy');
  await until(async () => (await page.evaluate(() => navigator.clipboard.readText()).catch(() => '')).length > 20, 8000);
  assert(!/Nota:/.test(await page.evaluate(() => navigator.clipboard.readText())), 'il testo copiato di una misura in un rapporto non ha nota');
  await page.click('#m-back');
  await page.waitForSelector('#view-editor:not([hidden])');
  await page.waitForTimeout(700);
  const report = await page.evaluate(async () => JSON.stringify(await (await import('/src/data/store.js')).listReports()));
  assert(report.includes('Cliente della prova') && !report.includes('Caldaia del signor Rossi') && !report.includes('xxxxxxxx'), 'nessuna nota nei rapporti');
  await finish(session);
});
