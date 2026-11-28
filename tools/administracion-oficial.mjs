import http from 'node:http';
import { stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { allowedRead, inlineHash, isPassengerPortrait, servePanelFile } from './consulta-oficial.mjs';

const directory = resolve(dirname(fileURLToPath(import.meta.url)), '../dist/administracion');
const official = 'https://stingray-app-9tqd9-djh6d.ondigitalocean.app';
const apiPath = /^\/api\/(auth\/login$|tour\/sales\/web\/|touradd\/web\/|admin\/planillas\/|(?:coordinator|passenger|branches|comunnes|tours|activities|suppliers|clients)\/web\/|buses(?:\/|$)|drivers(?:\/|$))/;
function end(res, status) { res.writeHead(status); res.end(); }

export function createAdminServer(send = fetch) {
  async function handle(req, res) {
    const host = '127.0.0.1:' + server.address().port;
    const origin = 'http://' + host;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'sha256-"+inlineHash+"'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://server.arcgisonline.com; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'");
    if (req.headers.host !== host || !req.url.startsWith('/') || req.url.startsWith('//') || /[\\#]/.test(req.url)) return end(res,403);
    const url = new URL(req.url, origin);
    const path = url.pathname;
    if (url.origin !== origin) return end(res,403);
    if (!path.startsWith('/api/') && !path.startsWith('/app/')) return servePanelFile(req, res, directory, path);
    const read = req.method === 'GET';
    const portrait = req.method === 'POST' && isPassengerPortrait(url);
    const changes = read && path.startsWith('/api/admin/profile-photos/') && allowedRead('GET', url);
    if (!apiPath.test(path) && !(read && path.startsWith('/app/services/')) && !portrait && !changes) return end(res,404);
    if (!['GET','POST','PUT','PATCH','DELETE'].includes(req.method)) return end(res,405);
    if ((req.headers.origin && req.headers.origin !== origin) || (!read && req.headers.origin !== origin)) return end(res,403);
    const login = path === '/api/auth/login' && !url.search && req.method === 'POST';
    const headers = { Accept:req.headers.accept || '*/*' };
    if (!login) {
      const auth = req.headers.authorization;
      if (!/^Bearer [^\s]+$/i.test(auth || '')) return end(res,401);
      headers.Authorization = auth;
    } else if (req.headers['content-type']?.split(';')[0] !== 'application/json') return end(res,415);
    if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
    const hasBody = !read && (Number(req.headers['content-length']) > 0 || !!req.headers['transfer-encoding']);
    if (portrait && hasBody) return end(res,400);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),120000);
    const onClose = () => { if (!res.writableEnded) controller.abort(); };
    res.on('close',onClose);
    try {
      const remote = await send(official + path + url.search,{method:req.method,headers,body:hasBody ? req : undefined,
        duplex: 'half', redirect:'error',signal:controller.signal});
      for (const key of ['content-type','content-disposition']) {
        const value = remote.headers.get(key);
        if (value) res.setHeader(key,value);
      }
      res.statusCode = remote.status;
      if (!remote.body) return res.end();
      await pipeline(Readable.fromWeb(remote.body),res);
    } finally { clearTimeout(timer); res.off('close',onClose); }
  }
  const server = http.createServer((req,res) => { handle(req,res).catch(() => {
    if (!res.headersSent && !res.destroyed) end(res,502); else res.destroy();
  }); });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!(await stat(resolve(directory,'index.html')).catch(() => null))?.isFile()) throw new Error('Compila build:administracion primero.');
  createAdminServer().listen(4324,'127.0.0.1',() => console.log('Administración Papigiras · http://127.0.0.1:4324/tours'));
}
