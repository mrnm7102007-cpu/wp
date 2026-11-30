import express from 'express';
import QRCode from 'qrcode';
import pino from 'pino';
import fs from 'fs';
import * as baileys from '@whiskeysockets/baileys';

const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = baileys;
const makeWASocket =
  typeof baileys.default === 'function' ? baileys.default
  : typeof baileys.default?.default === 'function' ? baileys.default.default
  : baileys.makeWASocket;

const API_KEY = process.env.API_KEY;

// Use AUTH_DIR if it's writable, otherwise fall back to ./auth (e.g. when no disk is attached)
let AUTH_DIR = process.env.AUTH_DIR || './auth';
try { fs.mkdirSync(AUTH_DIR, { recursive: true }); }
catch {
  console.log(`Cannot write to ${AUTH_DIR}, using ./auth instead`);
  AUTH_DIR = './auth';
  fs.mkdirSync(AUTH_DIR, { recursive: true });
}

let sock, qr, connected = false, info = 'starting';

async function connect() {
  try {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    let version;
    try { ({ version } = await fetchLatestBaileysVersion()); } catch {}

    sock = makeWASocket({
      auth: state,
      version,
      logger: pino({ level: 'silent' }),
      browser: ['WhatsApp API', 'Chrome', '1.0.0'],
    });

    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', ({ connection, lastDisconnect, qr: newQr }) => {
      if (newQr) { qr = newQr; info = 'qr ready'; console.log('QR ready'); }
      if (connection === 'open') { connected = true; qr = null; info = 'connected'; console.log('Connected'); }
      if (connection === 'close') {
        connected = false;
        const code = lastDisconnect?.error?.output?.statusCode;
        info = `closed (code ${code}), retrying...`;
        console.log(info, lastDisconnect?.error?.message);
        if (code === DisconnectReason.loggedOut) {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
          fs.mkdirSync(AUTH_DIR, { recursive: true });
        }
        setTimeout(connect, 3000);
      }
    });
  } catch (e) {
    info = 'error: ' + e.message;
    console.log(e);
    setTimeout(connect, 5000);
  }
}

const app = express();
app.use(express.json());

// Public endpoints (no key): / and /ping
app.get('/', (_, res) => res.send(connected ? 'Connected' : 'Not connected'));
app.get('/ping', (_, res) => res.send('ok'));

// Everything below needs the API key
app.use((req, res, next) => {
  if ((req.get('x-api-key') || req.query.key) !== API_KEY) return res.status(401).send('Wrong API key');
  next();
});

app.get('/qr', async (_, res) => {
  if (connected) return res.send('Already connected ✅');
  if (!qr) return res.send(`<meta http-equiv="refresh" content="5">Waiting for QR... Status: ${info}`);
  res.send(`<meta http-equiv="refresh" content="15">
    <body style="font-family:sans-serif;text-align:center">
    <h3>WhatsApp → Linked devices → Link a device</h3>
    <img src="${await QRCode.toDataURL(qr)}" width="300"></body>`);
});

app.post('/send', (req, res) => {
  const { numbers, message } = req.body;
  if (!connected) return res.status(503).send('WhatsApp not connected');
  if (!Array.isArray(numbers) || !message) return res.status(400).send('Need numbers (list) and message');
  res.send(`Sending to ${numbers.length} numbers...`);
  (async () => {
    for (const n of numbers) {
      try { await sock.sendMessage(`${String(n).replace(/\D/g, '')}@s.whatsapp.net`, { text: message }); }
      catch (e) { console.log('Failed:', n, e.message); }
      await new Promise((r) => setTimeout(r, 5000));
    }
  })();
});

process.on('unhandledRejection', (e) => console.log('Unhandled:', e));
app.listen(process.env.PORT || 3000);
connect();
