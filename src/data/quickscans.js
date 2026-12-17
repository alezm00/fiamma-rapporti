// Scansioni rapide: le ultime 20 letture, solo per rivedere i valori da ricopiare.
// Stanno nel localStorage del telefono; non hanno dati del cliente né foto.
// Ogni voce è { id, savedAt, json } e, se l'utente l'ha scritta, una breve nota { note }: la nota resta
// dentro la scansione rapida e non entra mai in un rapporto.

const KEY = 'testoqr.scans';
export const MAX_SCANS = 20;
export const NOTE_MAX = 500; // caratteri della nota

// FNV-1a: identificativo per le misure senza uuid
function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(16);
}

export function loadScans() {
    try {
        const list = JSON.parse(localStorage.getItem(KEY));
        // una nota che non è un testo (dati rovinati) si ignora
        return Array.isArray(list) ? list.map(({ note, ...scan }) => (typeof note === 'string' && note ? { ...scan, note } : scan)) : [];
    } catch {
        return [];
    }
}

const write = (list) => localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_SCANS)));

function save(list) {
    try {
        write(list);
    } catch {}
}

export const getScan = (id) => loadScans().find((s) => s.id === id);

// riscansionando lo stesso QR la voce sale in cima senza duplicarsi, e tiene la sua nota
export function addScan(json, report, now = Date.now()) {
    const id = report.uuid || hash(JSON.stringify(json));
    const list = loadScans();
    const note = list.find((s) => s.id === id)?.note;
    const entry = { id, savedAt: now, json, ...(note && { note }) };
    save([entry, ...list.filter((s) => s.id !== id)]);
    return entry;
}

// La nota di una scansione: senza spazi ai bordi, al massimo NOTE_MAX caratteri; vuota = nessuna nota.
// Restituisce la voce aggiornata, o null se la scansione non c'è più; se la memoria non lascia scrivere, lancia l'errore.
export function setScanNote(id, text) {
    const list = loadScans();
    const entry = list.find((s) => s.id === id);
    if (!entry) return null;
    const note = String(text ?? '').trim().slice(0, NOTE_MAX).trim();
    delete entry.note;
    if (note) entry.note = note;
    write(list);
    return entry;
}

export const removeScan = (id) => save(loadScans().filter((s) => s.id !== id));
export const clearScans = () => save([]);
