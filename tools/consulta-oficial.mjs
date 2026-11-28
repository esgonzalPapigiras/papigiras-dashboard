import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(project, 'dist/consulta');
const upstream = 'https://stingray-app-9tqd9-djh6d.ondigitalocean.app';
const login = '/api/auth/login';
const ranking = '/api/tour/sales/web/bestCoordinator';
const sessionPath = '/consulta/session';
const logout = '/consulta/logout';
const routes = new Set(['/', '/login', '/dashboard', '/maps', '/archivos', '/informes', '/tours',
  '/coordinator', '/passenger', '/bus', '/school', '/activities', '/programs', '/suppliers', '/branch', '/communes']);

// Only operations called by this frontend and implemented as reads by the official API.
const reads = new Map();
function routesWith(params, ...paths) {
  for (const path of paths) reads.set(path, params);
}
routesWith('', '/api/tour/sales/web/files/overview', '/api/tour/sales/web/getFull', '/api/tour/sales/web/get', '/api/tour/sales/web/export',
  '/api/tour/sales/web/get/count', '/api/tour/sales/web/get/countbyyear', '/api/clients/web/get/count',
  '/api/passenger/web/get/count', '/api/passenger/web/get/all', '/api/coordinator/web/get',
  '/api/coordinator/web/get/report', '/api/buses/getAll', '/api/comunnes/web/get',
  '/api/comunnes/web/get/college', '/api/tours/web/get', '/api/tours/web/get/count',
  '/api/activities/web/get', '/api/suppliers/web/get', '/api/branches/web/get', '/app/services/last/positions');
routesWith('id', '/api/tour/sales/web/getDetails', '/api/tour/sales/web/get/bus',
  '/api/tour/sales/web/get/tripulation', '/api/tour/sales/web/get/hotels', '/api/tour/sales/web/get/avion',
  '/api/tour/sales/web/generate-pdf', '/api/passenger/web/get/tour', '/api/passenger/web/get/tour/adult',
  '/api/coordinator/web/get/byid', '/api/branches/web/get/byid', '/api/comunnes/web/get/byid',
  '/api/touradd/web/activities/getlist');
routesWith('idtour', '/api/tour/sales/web/getDocument');
routesWith('idTour', '/app/services/gps/data');
routesWith('tourId', '/app/services/get/create-hito', '/app/services/internal-documents');
routesWith('idTour idHito', '/app/services/get/detail/create-hito');
routesWith('idTour photoId', '/app/services/get/detail/create-hito/photo');
routesWith('folderName fileName', '/api/tour/sales/web/download');
routesWith('tourId idPassenger identificacion', '/app/services/get/pdf/view/medical-records');

function queryMatches(query, fields) {
  const keys = fields ? fields.split(' ') : [];
  return [...query.keys()].length === keys.length && keys.every(key => {
    const value = query.get(key);
    return !!value && value.length <= 500 && !/[\x00-\x1f\x7f]/.test(value);
  });
}

export function isPassengerPortrait(url) {
  if (url.pathname !== '/app/services/get/fotos/passenger' || !queryMatches(url.searchParams, 'tourId passengerId')) return false;
  const id = url.searchParams.get('passengerId');
  return /^[1-9]\d{0,17}$/.test(url.searchParams.get('tourId')) && /^[a-zA-Z0-9][a-zA-Z0-9. -]{0,127}$/.test(id) && !id.includes('..');
}

export function allowedRead(method, url) {
  const { pathname, searchParams } = url;
  // The legacy ranking endpoint accepts a POST with an empty body and only reads a yearly report.
  if (method === 'POST' && pathname === ranking)
    return queryMatches(searchParams, 'year') && /^\d{4}$/.test(searchParams.get('year'));
  if (method === 'POST' && isPassengerPortrait(url)) return true;
  if (method !== 'GET') return false;
  if (/^\/api\/admin\/profile-photos\/(coordinator|passenger)\/changes$/.test(pathname))
    return !url.search || (queryMatches(searchParams, 'after') &&
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(searchParams.get('after')));
  if (/^\/api\/tour\/sales\/web\/tours\/\d+\/hitos$/.test(pathname)) return !url.search;
  if (/^\/api\/tour\/sales\/web\/tours\/\d+\/hitos\/\d+\/photos\/\d+$/.test(pathname))
    return !url.search || (queryMatches(searchParams, 'thumbnail') && searchParams.get('thumbnail') === 'true');
  if (reads.has(pathname)) return queryMatches(searchParams, reads.get(pathname));
  if (/^\/api\/tour\/sales\/web\/tours\/\d+\/coordinators$/.test(pathname) ||
      /^\/api\/buses\/obtainBus\/\d+$/.test(pathname) ||
      /^\/api\/coordinator\/web\/images\/[a-zA-Z0-9.-]+$/.test(pathname)) return !url.search;
  return /^\/app\/services\/internal-documents\/[a-zA-Z0-9-]+$/.test(pathname) &&
    queryMatches(searchParams, 'tourId');
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
export const inlineHash = createHash('sha256').update('window.global = window;').digest('base64');
const ttl = 60 * 60 * 1000;

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(obj === undefined ? undefined : JSON.stringify(obj));
}
export async function servePanelFile(req, res, directory, path) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, {});
  const file = routes.has(path) ? resolve(directory, 'index.html') : resolve(directory, '.' + decodeURIComponent(path));
  if (!file.startsWith(directory + sep) || !mime[extname(file)] || !(await stat(file).catch(() => null))?.isFile())
    return json(res, 404, {});
  res.setHeader('Content-Type', mime[extname(file)]);
  if (req.method === 'HEAD') return res.end();
  return pipeline(createReadStream(file), res);
}

async function jsonBody(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('formato');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw new Error('tamaño');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createConsultationServer(fetchOfficial = fetch, lab = false) {
  const target = lab ? 'http://127.0.0.1:8084' : upstream;
  const cookieName = lab ? 'papigiras_consulta_lab' : 'papigiras_consulta';
  const sessions = new Map();
  const sweep = setInterval(() => {
    for (const [key, entry] of sessions) if (entry.until <= Date.now()) sessions.delete(key);
  }, 60000).unref();

  async function handle(req, res, server) {
    const host = '127.0.0.1:' + server.address().port;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'sha256-" + inlineHash +
      "'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:" + (lab ? "" : " https://server.arcgisonline.com") + "; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'");
    if (req.headers.host !== host || !req.url.startsWith('/') || req.url.startsWith('//') || /[\\#]/.test(req.url))
      return json(res, 403, {});
    const origin = 'http://' + host;
    const url = new URL(req.url, origin);
    const path = url.pathname;
    if (url.origin !== origin) return json(res, 403, {});
    if (!path.startsWith('/api/') && !path.startsWith('/app/') && !path.startsWith('/consulta/')) {
      return servePanelFile(req, res, dist, path);
    }
    if (req.headers['x-papigiras-consulta'] !== '1' ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.method === 'POST' && req.headers.origin !== origin)) return json(res, 403, {});
    const key = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
    const entry = sessions.get(key);
    const current = entry && entry.until > Date.now() ? entry : null;
    if (entry && !current) sessions.delete(key);

    if (path === sessionPath && req.method === 'GET' && !url.search) return json(res, 200, { authenticated: !!current });
    if (path === logout && req.method === 'POST' && !url.search) {
      sessions.delete(key);
      res.setHeader('Set-Cookie', cookieName + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
      return json(res, 204);
    }
    const signingIn = path === login && req.method === 'POST' && !url.search;
    if (!signingIn && !allowedRead(req.method, url)) return json(res, 405, { message: 'Solo lectura' });
    if (!signingIn && !current) return json(res, 401, { message: 'Inicia sesión en el panel' });

    const headers = { Accept: '*/*' };
    let body;
    if (req.method === 'POST' && isPassengerPortrait(url)) {
      if (Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding']) return json(res, 400, {});
    } else if (req.method === 'POST') {
      let form;
      try { form = await jsonBody(req); } catch { return json(res, 400, {}); }
      if (signingIn) {
        if (typeof form?.email !== 'string' || !form.email.trim() || typeof form.password !== 'string' || !form.password)
          return json(res, 400, {});
        body = JSON.stringify({ email: form.email, password: form.password });
      } else {
        if (!form || typeof form !== 'object' || Array.isArray(form) || Object.keys(form).length) return json(res, 400, {});
        body = '{}';
      }
      headers['Content-Type'] = 'application/json';
    }
    if (!signingIn) headers.Authorization = current.authorization;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    const abortOnClose = () => { if (!res.writableEnded) controller.abort(); };
    res.on('close', abortOnClose);
    try {
      const galleryRead = lab && req.method === 'GET' && path === '/app/services/get/create-hito';
      const tripId = url.searchParams.get('tourId');
      if (galleryRead && !/^[1-9]\d{0,17}$/.test(tripId || '')) return json(res, 400, {});
      const resource = galleryRead ? '/api/tour/sales/web/tours/' + tripId + '/hitos' : path + url.search;
      const remote = await fetchOfficial(target + resource, {
        method: req.method, headers, body, redirect: 'error', signal: controller.signal
      });
      if (signingIn) {
        if (!remote.ok) { await remote.body?.cancel(); return json(res, remote.status, {}); }
        const { token } = await remote.json();
        if (typeof token !== 'string' || !token.trim() || /[\r\n]/.test(token)) return json(res, 502, {});
        const sessionId = randomBytes(32).toString('hex');
        sessions.delete(key);
        sessions.set(sessionId, { authorization: 'Bearer ' + token.trim().replace(/^Bearer\s+/i, ''), until: Date.now() + ttl });
        res.setHeader('Set-Cookie', cookieName + '=' + sessionId + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + ttl / 1000);
        return json(res, 200, { authenticated: true });
      }
      if (!remote.ok) {
        await remote.body?.cancel();
        if (remote.status === 401 || (remote.status === 403 && path === '/api/tour/sales/web/getFull')) {
          sessions.delete(key);
          return json(res, 401, {});
        }
        return json(res, remote.status, {});
      }
      res.writeHead(remote.status, { 'Content-Type': remote.headers.get('content-type') || 'application/octet-stream' });
      if (!remote.body) return res.end();
      await pipeline(Readable.fromWeb(remote.body), res);
    } finally {
      clearTimeout(timeout);
      res.off('close', abortOnClose);
    }
  }
  const server = http.createServer((req, res) => {
    handle(req, res, server).catch(() => {
      if (!res.headersSent && !res.destroyed) json(res, 502, { message: 'No se pudo consultar el servidor' });
      else res.destroy();
    });
  });
  server.once('close', () => { clearInterval(sweep); sessions.clear(); });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!(await stat(resolve(dist, 'index.html')).catch(() => null))?.isFile())
    throw new Error('Compila la configuración consulta en dist/consulta antes de iniciar.');
  const lab = process.argv.includes('--lab');
  const port = lab ? 4325 : 4318;
  createConsultationServer(fetch, lab).listen(port, '127.0.0.1', () => console.log('Panel Papigiras · http://127.0.0.1:' + port + '/dashboard'));
}
