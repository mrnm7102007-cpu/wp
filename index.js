import express from 'express';
import QRCode from 'qrcode';
import pino from 'pino';
import fs from 'fs';
import * as baileys from '@whiskeysockets/baileys';

const { useMultiFileAuthState, DisconnectReason } = baileys;
const makeWASocket =
  typeof baileys.default === 'function' ? baileys.default
  : typeof baileys.default?.default === 'function' ? baileys.default.default
  : baileys.makeWASocket;

const API_KEY = process.env.API_KEY;
const AUTH_DIR = process.env.AUTH_DIR || './auth';
let sock, qr, connected = false;

async function connect() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr: newQr }) => {
    if (newQr) qr = newQr;
    if (connection === 'open') { connected = true; qr = null; console.log('Connected'); }
    if (connection === 'close') {
      connected = false;
      if (lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut) {
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
      }
      setTimeout(connect, 3000);
    }
  });
}

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  if (req.path === '/') return next();
  if ((req.get('x-api-key') || req.query.key) !== API_KEY) return res.status(401).send('Wrong API key');
  next();
});

app.get('/', (_, res) => res.send(connected ? 'Connected' : 'Not connected'));

app.get('/qr', async (_, res) => {
  if (connected) return res.send('Already connected ✅');
  if (!qr) return res.send('Wait a few seconds and refresh...');
  res.send(`<meta http-equiv="refresh" content="20"><img src="${await QRCode.toDataURL(qr)}" width="300">`);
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

app.listen(process.env.PORT || 3000);
connect();
