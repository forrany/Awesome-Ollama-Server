import { NextResponse } from 'next/server';

const MAX_BODY_BYTES = 16 * 1024;

export function apiError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export function serverNotAllowed(reason: 'invalid' | 'not_allowed') {
  return apiError('server_not_allowed', reason === 'invalid' ? 400 : 403);
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | Response> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') return apiError('json_required', 415);
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
    return apiError('body_too_large', 413);
  }
  if (!request.body) return apiError('invalid_json', 400);

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let byteCount = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteCount += value.byteLength;
      if (byteCount > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return apiError('body_too_large', 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return apiError('invalid_json', 400);
    }
    return value as Record<string, unknown>;
  } catch {
    return apiError('invalid_json', 400);
  } finally {
    reader.releaseLock();
  }
}
