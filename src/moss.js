export function parseSSEChunk(chunk, carry = '') { const lines = (carry + chunk).split(/\r?\n/); const rest = lines.pop() ?? ''; const events = []; for (const line of lines) if (line.startsWith('data:')) { const data = line.slice(5).trim(); if (data && data !== '[DONE]') { try { events.push(JSON.parse(data)); } catch { throw new Error('Moss returned malformed SSE JSON.'); } } } return { events, carry: rest }; }
export async function measureMossTTFT({ projectId, projectKey, prompt, indexes = ['relaydesk-runbook'], fetchFn = fetch, now = () => performance.now(), timeoutMs = 30_000 }) {
  if (!projectId?.trim() || !projectKey) throw new Error('Enter a Moss project id and key to measure live TTFT.');
  const started = now();
  const controller = new AbortController();
  let timedOut = false;
  const timeoutLabel = timeoutMs % 1000 === 0 ? `${timeoutMs / 1000} seconds` : `${timeoutMs} ms`;
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  let reader;
  try {
    let response;
    try {
      response = await fetchFn('https://inference.moss.dev/v1/responses', { method:'POST', headers:{ Authorization:`Bearer ${projectId}:${projectKey}`, 'Content-Type':'application/json', Accept:'text/event-stream' }, body:JSON.stringify({ model:'moss/fastlane-1', input:prompt, indexes, stream:true }), signal:controller.signal });
    } catch {
      if (timedOut) throw new Error(`Moss request timed out after ${timeoutLabel}.`);
      throw new Error('Could not reach Moss inference. Check your connection and try again.');
    }
    if (!response.ok) throw new Error(`Moss request failed (${response.status}). Check the project credentials and index name.`);
    if (!response.body?.getReader) throw new Error('Moss response did not include a readable stream.');
    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let carry = '';
    while (true) {
      let chunk;
      try { chunk = await reader.read(); }
      catch { if (timedOut) throw new Error(`Moss request timed out after ${timeoutLabel}.`); throw new Error('Moss stream was interrupted before the first response text.'); }
      const { value, done } = chunk;
      if (done) break;
      const parsed = parseSSEChunk(decoder.decode(value, { stream: true }), carry);
      carry = parsed.carry;
      const event = parsed.events.find(item => item.type === 'response.output_text.delta' && typeof item.delta === 'string' && item.delta.trim().length > 0);
      if (event) {
        const ttftMs = now() - started;
        controller.abort();
        await reader.cancel().catch(() => {});
        return { ttftMs, event };
      }
    }
    if (timedOut) throw new Error(`Moss request timed out after ${timeoutLabel}.`);
    throw new Error('Moss stream ended before the first non-empty response.output_text.delta event.');
  } finally {
    clearTimeout(timeout);
    reader?.releaseLock?.();
  }
}
