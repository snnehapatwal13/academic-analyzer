import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

afterEach(() => vi.restoreAllMocks());

const reply = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(body), { status }));

describe('api client', () => {
  it('calls /api with cookies and returns JSON', async () => {
    const spy = reply(200, { status: 'ok' });
    await expect(api('GET', '/health')).resolves.toEqual({ status: 'ok' });
    expect(spy).toHaveBeenCalledWith('/api/health', expect.objectContaining({ method: 'GET', credentials: 'include' }));
  });

  it('turns an error response into an ApiError with the server message', async () => {
    reply(409, { detail: 'The student already has 3 active topics.' });
    await expect(api('POST', '/interventions', {})).rejects.toMatchObject({
      status: 409,
      message: 'The student already has 3 active topics.',
    });
    reply(422, { detail: [{ msg: 'field required' }, { msg: 'bad value' }] });
    await expect(api('POST', '/x', {})).rejects.toBeInstanceOf(ApiError);
  });
});
