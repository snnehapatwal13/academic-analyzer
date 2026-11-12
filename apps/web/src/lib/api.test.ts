import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

afterEach(() => vi.restoreAllMocks());

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('api client', () => {
  it('calls /api with cookies and the CSRF header and returns JSON', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, { status: 'ok' }));
    await expect(api('GET', '/health')).resolves.toEqual({ status: 'ok' });
    expect(spy).toHaveBeenCalledWith('/api/health', expect.objectContaining({ method: 'GET', credentials: 'include', headers: { 'X-Requested-With': 'fetch' } }));
  });

  it('turns an error response into an ApiError with the server message', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(409, { detail: 'The student already has 3 active topics.' }));
    await expect(api('POST', '/interventions', {})).rejects.toMatchObject({ status: 409, message: 'The student already has 3 active topics.' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(422, { detail: [{ msg: 'field required' }, { msg: 'bad value' }] }));
    await expect(api('POST', '/x', {})).rejects.toThrow('field required; bad value');
    await expect(api('POST', '/x', {})).rejects.toBeInstanceOf(ApiError);
  });

  it('refreshes an expired session once and retries the call', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(401, { detail: 'Your session has expired.' }))
      .mockResolvedValueOnce(json(200, {})) // POST /auth/refresh
      .mockResolvedValueOnce(json(200, { rows: 3 }));
    await expect(api('GET', '/classes')).resolves.toEqual({ rows: 3 });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['/api/classes', '/api/auth/refresh', '/api/classes']);
  });

  it('shares one refresh between simultaneous calls', async () => {
    let refreshes = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/refresh') {
        refreshes += 1;
        return json(200, {});
      }
      return refreshes === 0 ? json(401, { detail: 'expired' }) : json(200, { ok: true });
    });
    await Promise.all([api('GET', '/a'), api('GET', '/b'), api('GET', '/c')]);
    expect(refreshes).toBe(1);
  });

  it('gives up with a 401 when the refresh fails, and never loops on auth calls', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => (String(input) === '/api/auth/refresh' ? json(401, {}) : json(401, { detail: 'Sign in to continue.' })));
    await expect(api('GET', '/classes')).rejects.toMatchObject({ status: 401, message: 'Sign in to continue.' });
    spy.mockClear();
    await expect(api('POST', '/auth/login', { email: 'a', password: 'b' })).rejects.toMatchObject({ status: 401 });
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
