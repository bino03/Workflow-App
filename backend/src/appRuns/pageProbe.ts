/**
 * Whether `GET /` on a local port answers 2xx with an HTML page: a front-end dev server (ADR 0042). Only ports the OS
 * listed as the project's are asked, always on localhost, and redirects are never followed — a backend that sends `/` to
 * a login page (302) is not a front-end. The body is not read.
 */
export async function servesPage(port: number, timeoutMs = 1_500): Promise<boolean> {
  try {
    const response = await fetch(`http://localhost:${port}/`, {
      redirect: 'manual',
      headers: { accept: 'text/html' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel().catch(() => undefined);
    const type = (response.headers.get('content-type') ?? '').toLowerCase();
    return response.status >= 200 && response.status < 300 && type.includes('text/html');
  } catch {
    return false;
  }
}
