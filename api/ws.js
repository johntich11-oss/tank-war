// The room server on Vercel, at /api/ws.
const server = require('http').createServer((req, res) => { res.writeHead(426, { 'Content-Type': 'text/plain' }); res.end('This address is for game connections only.'); });
require('../lib/relay')(server);
module.exports = server;
