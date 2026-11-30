# Setup (4 steps)

1. Upload this folder to a GitHub repo.
2. On Render: New > Web Service > pick your repo.
   - Build Command: npm install
   - Start Command: npm start
   - Environment: add API_KEY = (your secret password)
   - Environment: add AUTH_DIR = /data/auth
   - Disks: add a disk, Mount Path = /data   (this keeps you logged in)
3. Open https://YOUR-APP.onrender.com/qr?key=YOUR_API_KEY
   and scan the QR in WhatsApp > Linked devices > Link a device.
4. Send messages:

curl -X POST https://YOUR-APP.onrender.com/send \
  -H "x-api-key: YOUR_API_KEY" -H "Content-Type: application/json" \
  -d '{"numbers":["8801XXXXXXXXX","8801YYYYYYYYY"],"message":"Hello!"}'

Numbers = country code + number, no "+" and no leading 0.
