import { createHash, timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { NextResponse } from 'next/server';
import { isAllowedServer } from '@/lib/allowed-servers';
import { apiError, readJsonObject, serverNotAllowed } from '@/lib/api-request';

function tokenDigest(value: string) {
  return createHash('sha256').update(value).digest();
}

export async function POST(request: Request) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return apiError('admin_unavailable', 503);

  const suppliedToken = request.headers.get('x-admin-token') ?? '';
  if (!timingSafeEqual(tokenDigest(token), tokenDigest(suppliedToken))) {
    return apiError('unauthorized', 401);
  }

  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const server = isAllowedServer(body.server);
  if (!server.ok) return serverNotAllowed(server.reason);

  try {
    const redis = new Redis({
      url: process.env.UPSTASH_REDIS_URL!,
      token: process.env.UPSTASH_REDIS_TOKEN!,
    });
    const added = await redis.sadd('ollama:servers', encodeURIComponent(server.origin));
    return NextResponse.json({ success: true, exists: added === 0 });
  } catch (error) {
    console.error('更新服务器列表失败:', error);
    return apiError('Failed to update servers', 500);
  }
}
