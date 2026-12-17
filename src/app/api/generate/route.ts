import { isAllowedServer } from '@/lib/allowed-servers';
import { apiError, readJsonObject, serverNotAllowed } from '@/lib/api-request';

export const maxDuration = 50; // 设置最大执行时间为 50 秒

export async function POST(request: Request) {
  const body = await readJsonObject(request);
  if (body instanceof Response) return body;
  const { model, prompt } = body;
  const server = isAllowedServer(body.server);
  if (!server.ok) return serverNotAllowed(server.reason);
  if (typeof model !== 'string' || !model.trim() || model.length > 120) {
    return apiError('invalid_model', 400);
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000) {
    return apiError('invalid_prompt', 400);
  }

  const encoder = new TextEncoder();
  try {
    const response = await fetch(`${server.origin}/api/generate`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        prompt,
        stream: true,
        options: {
          temperature: 0.7,
          top_p: 0.9,
        }
      }),
    });

    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return apiError('Generation failed', 502);
    }

    // 创建转换流来处理数据
    const transformStream = new TransformStream({
      async transform(chunk, controller) {
        try {
          // 将二进制数据转换为文本
          const text = new TextDecoder().decode(chunk);
          // 分割成行并过滤掉空行
          const lines = text.split('\n').filter(line => line.trim());

          for (const line of lines) {
            try {
              // 尝试解析每一行 JSON
              const data = JSON.parse(line.replace(/^data: /, ''));
              // 只处理包含 response 的数据
              if (data.response) {
                controller.enqueue(encoder.encode(data.response));
              }
              // 如果是最后一条消息，可以处理其他信息
              if (data.done) {
                break;
              }
            } catch (e) {
              // 如果解析失败，尝试直接发送内容
              if (line.includes('response')) {
                const match = line.match(/"response":"([^"]*?)"/);
                if (match && match[1]) {
                  controller.enqueue(encoder.encode(match[1]));
                }
              }
              console.error('处理数据块错误:', e);
              continue;
            }
          }
        } catch (error) {
          console.error('处理数据块错误:', error);
        }
      }
    });

    // 将响应通过转换流处理
    return new Response(response.body.pipeThrough(transformStream));
  } catch (error) {
    console.error('生成错误:', error);
    return apiError('Generation failed', 502);
  }
}
