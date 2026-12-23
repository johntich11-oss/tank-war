// Runs the whole game on this computer: npm start
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = process.env.PORT || 3000;
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (url !== '/' && url !== '/index.html') { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, 'public', 'index.html'), (err, html) => {
    if (err) { res.writeHead(500); return res.end('public/index.html is missing'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(html);
  });
});
require('./lib/relay')(server);
server.listen(PORT, () => {
  console.log(`Tank War is running.\n  This computer:  http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  Same network:   http://${a.address}:${PORT}`);
});
