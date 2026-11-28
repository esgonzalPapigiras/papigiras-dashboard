import assert from 'node:assert/strict';
import { once } from 'node:events';
import { allowedRead, createConsultationServer } from './consulta-oficial.mjs';

const tourPath = '/api/tour/sales/web/getFull';
const teamPath = '/api/tour/sales/web/tours/910001/coordinators';
const testBase = 'http://127.0.0.1';
const checked = (method, path) => allowedRead(method, new URL(path, testBase));
const albumPath = '/api/tour/sales/web/tours/910001/hitos';
const imagePath = albumPath + '/91/photos/92';
assert(checked('GET', albumPath) && checked('GET', imagePath) && checked('GET', imagePath + '?thumbnail=true'));
assert(!checked('POST', albumPath) && !checked('POST', imagePath) && !checked('DELETE', imagePath));
assert(!checked('GET', imagePath + '?folder=abc') && !checked('GET', albumPath + '?tourId=2'));
assert(checked('GET', tourPath));
assert(checked('GET', teamPath));
assert(!checked('PUT', teamPath));
assert(checked('GET', '/app/services/internal-documents/8a-23?tourId=1'));
assert(checked('POST', '/api/tour/sales/web/bestCoordinator?year=2026'));
assert(!checked('GET', tourPath + '?unexpected=1'));
assert(!checked('GET', '/api/tour/sales/web/delete?id=1'));
assert(!checked('POST', '/app/services/medical-records'));
assert(!checked('PATCH', tourPath));

const requests = [];
const server = createConsultationServer(async (url, options) => {
  const path = new URL(url).pathname;
  assert.equal(new URL(url).origin, 'https://stingray-app-9tqd9-djh6d.ondigitalocean.app');
  requests.push(path);
  if (path === '/api/auth/login') {
    assert.equal(options.method, 'POST');
    return Response.json({ token: 'Bearer synthetic-for-local-check' });
  }
  assert.equal(options.headers.Authorization, 'Bearer synthetic-for-local-check');
  if (path === '/api/coordinator/web/get') return new Response(null, { status: 401 });
  return Response.json([]);
});
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = testBase + ':' + server.address().port;
  const headers = { Origin: origin, 'Content-Type': 'application/json', 'X-Papigiras-Consulta': '1' };
  const request = (path, method = 'GET', body, h = headers) =>
    fetch(origin + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.equal((await request(tourPath)).status, 401);
  assert.equal((await request('/api/auth/login', 'POST', {}, { ...headers, Origin: 'http://example.invalid' })).status, 403);
  assert.equal((await request('/api/auth/login', 'POST', {})).status, 400);
  assert.equal(requests.length, 0);

  async function signIn() {
    const res = await request('/api/auth/login', 'POST', { email: 'fixture@example.invalid', password: 'fixture' });
    assert.deepEqual(await res.json(), { authenticated: true });
    const cookie = res.headers.get('set-cookie');
    assert(cookie.includes('HttpOnly') && cookie.includes('SameSite=Strict') && !cookie.includes('synthetic'));
    return cookie.split(';')[0];
  }
  headers.Cookie = await signIn();
  assert.deepEqual(await (await request('/consulta/session')).json(), { authenticated: true });
  assert.deepEqual(await (await request(tourPath)).json(), []);
  assert.deepEqual(await (await request(teamPath)).json(), []);
  const reads = requests.length;
  for (const [path, method, body] of [
    ['/api/tour/sales/web/create', 'POST', {}], ['/api/tour/sales/web/delete?id=1', 'GET'],
    ['/app/services/medical-records', 'POST', {}], [tourPath, 'PUT', {}],
    [teamPath, 'PUT', { coordinatorIds: [910001] }],
    ['/api/tour/sales/web/bestCoordinator?year=2026', 'POST', { write: true }]
  ]) assert((await request(path, method, body)).status >= 400);
  assert.equal(requests.length, reads);
  assert.equal((await request('/api/tour/sales/web/bestCoordinator?year=2026', 'POST', {})).status, 200);
  assert.equal((await request('/consulta/logout', 'POST', {})).status, 204);
  assert.equal((await request(tourPath)).status, 401);
  headers.Cookie = await signIn();
  assert.equal((await request('/api/coordinator/web/get')).status, 401);
  assert.deepEqual(await (await request('/consulta/session')).json(), { authenticated: false });
  console.log('Consulta verificada con datos sintéticos: sesión, permisos, informes, caducidad y bloqueo de escrituras.');
} finally {
  server.closeAllConnections();
  server.close();
}
