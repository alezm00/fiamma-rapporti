// Le scansioni rapide e la loro nota (in Node non c'è localStorage: se ne mette uno finto)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { addScan, setScanNote, getScan, loadScans, removeScan, MAX_SCANS, NOTE_MAX } from '../../src/data/quickscans.js';

const store = new Map();
globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
};
beforeEach(() => store.clear());

const json = (n) => ({ type: { name: 'Prova' }, n });
const scan = (n, uuid = `uuid-${n}`, now = 1000 + n) => addScan(json(n), { uuid }, now);

test('scansione rapida: una voce nuova non ha nota', () => {
    const entry = scan(1);
    assert.deepEqual(Object.keys(entry).sort(), ['id', 'json', 'savedAt']);
    assert.equal(getScan('uuid-1').note, undefined);
});

test('nota: si salva, senza spazi ai bordi, e resta dopo aver riletto le voci', () => {
    scan(1);
    const entry = setScanNote('uuid-1', '  Caldaia del signor Rossi\nseconda riga  ');
    assert.equal(entry.note, 'Caldaia del signor Rossi\nseconda riga');
    assert.equal(getScan('uuid-1').note, 'Caldaia del signor Rossi\nseconda riga');
    assert.equal(loadScans().length, 1);
    // la nota sta dentro la voce salvata, insieme alla misura
    assert.deepEqual(JSON.parse(store.get('testoqr.scans'))[0], { id: 'uuid-1', savedAt: 1001, json: json(1), note: 'Caldaia del signor Rossi\nseconda riga' });
});

test('nota: vuota toglie il campo, troppo lunga si taglia, id che non c\'è non fa niente', () => {
    scan(1);
    setScanNote('uuid-1', 'x');
    assert.equal(setScanNote('uuid-1', '   ').note, undefined);
    assert.equal('note' in JSON.parse(store.get('testoqr.scans'))[0], false, 'il campo sparisce, non resta vuoto');
    assert.equal(setScanNote('uuid-1', 'a'.repeat(NOTE_MAX + 100)).note.length, NOTE_MAX);
    assert.equal(setScanNote('uuid-1', `${'a'.repeat(NOTE_MAX - 1)} \n b`).note, 'a'.repeat(NOTE_MAX - 1), 'dopo il taglio niente spazi in fondo');
    assert.equal(setScanNote('non-c-e', 'ciao'), null);
    assert.equal(loadScans().length, 1);
    assert.equal(setScanNote('uuid-1', undefined).note, undefined);
});

test('nota: se la memoria non lascia scrivere l\'errore si vede', () => {
    scan(1);
    const old = globalThis.localStorage.setItem;
    globalThis.localStorage.setItem = () => { throw new DOMException('piena', 'QuotaExceededError'); };
    try {
        assert.throws(() => setScanNote('uuid-1', 'ciao'), { name: 'QuotaExceededError' });
        assert.doesNotThrow(() => scan(2), 'aggiungere una scansione non lancia: come prima');
    } finally {
        globalThis.localStorage.setItem = old;
    }
});

test('rileggere lo stesso QR: la voce sale in cima e tiene la sua nota', () => {
    scan(1);
    scan(2);
    setScanNote('uuid-1', 'da ricordare');
    const again = scan(1, 'uuid-1', 5000);
    assert.equal(again.note, 'da ricordare');
    assert.equal(again.savedAt, 5000);
    assert.deepEqual(loadScans().map((s) => s.id), ['uuid-1', 'uuid-2'], 'una sola voce per QR, l\'ultima in cima');
    assert.equal(getScan('uuid-1').note, 'da ricordare');
    assert.equal(getScan('uuid-2').note, undefined, 'un altro QR parte senza nota');
});

test('nota: dopo il taglio a 20 voci restano le note di quelle che restano', () => {
    for (let i = 1; i <= MAX_SCANS; i++) scan(i);
    setScanNote('uuid-2', 'resta');
    setScanNote('uuid-3', 'resta anche questa');
    scan(21); // la più vecchia (uuid-1) esce
    const ids = loadScans().map((s) => s.id);
    assert.equal(ids.length, MAX_SCANS);
    assert.ok(!ids.includes('uuid-1'));
    assert.equal(getScan('uuid-2').note, 'resta');
    assert.equal(getScan('uuid-3').note, 'resta anche questa');
    removeScan('uuid-2');
    assert.equal(getScan('uuid-2'), undefined);
});

test('nota: dati rovinati o voci senza nota restano leggibili', () => {
    store.set('testoqr.scans', JSON.stringify([
        { id: 'a', savedAt: 1, json: json(1) },
        { id: 'b', savedAt: 2, json: json(2), note: 5 },
        { id: 'c', savedAt: 3, json: json(3), note: '' },
        { id: 'd', savedAt: 4, json: json(4), note: 'ok' },
    ]));
    assert.deepEqual(loadScans().map((s) => [s.id, s.note]), [['a', undefined], ['b', undefined], ['c', undefined], ['d', 'ok']]);
    assert.equal(loadScans().some((s) => 'note' in s && typeof s.note !== 'string'), false);
    store.set('testoqr.scans', 'non è json');
    assert.deepEqual(loadScans(), []);
});
