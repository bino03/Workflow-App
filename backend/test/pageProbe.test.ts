import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { servesPage } from '../src/appRuns/pageProbe.js';

/** A local server answering `/` with a fixed status and content type. */
function serve(status: number, type: string, headers: Record<string, string> = {}): Promise<Server> {
  const server = createServer((_request, response) => {
    response.writeHead(status, { 'content-type': type, ...headers });
    response.end(type.includes('html') ? '<!doctype html><title>x</title>' : '{"status":404}');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}
const portOf = (server: Server) => (server.address() as AddressInfo).port;

describe('servesPage (ADR 0042)', () => {
  const servers: Record<string, Server> = {};
  beforeAll(async () => {
    servers.vite = await serve(200, 'text/html; charset=utf-8');
    servers.api = await serve(404, 'application/json');
    servers.login = await serve(302, 'text/html', { location: 'http://localhost/login' });
    servers.whitelabel = await serve(500, 'text/html;charset=UTF-8');
  });
  afterAll(async () => {
    await Promise.all(Object.values(servers).map((server) => new Promise((resolve) => server.close(resolve))));
  });

  it('a 2xx HTML page is a front-end', async () => {
    expect(await servesPage(portOf(servers.vite!))).toBe(true);
  });

  it('JSON, a redirect to a login page and an HTML error page are not', async () => {
    expect(await servesPage(portOf(servers.api!))).toBe(false);
    expect(await servesPage(portOf(servers.login!))).toBe(false);
    expect(await servesPage(portOf(servers.whitelabel!))).toBe(false);
  });

  it('a closed port is not, without throwing', async () => {
    const closed = await serve(200, 'text/html');
    const port = portOf(closed);
    await new Promise((resolve) => closed.close(resolve));
    expect(await servesPage(port, 500)).toBe(false);
  });
});
