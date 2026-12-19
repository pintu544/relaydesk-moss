import test from 'node:test';
import assert from 'node:assert/strict';
import { createTask, transition, completeStep, logDecision, verifyChain, remember, recall, bm25Search, serialize, restore, persistTask, restoreTask, resumeBrief, percentile, benchStats, runEvals } from '../src/engine.js';
import { RUNBOOK, SCENARIOS, EVAL_QUERIES } from '../src/data.js';
import { parseSSEChunk, measureMossTTFT } from '../src/moss.js';
import { escapeHTML } from '../src/html.js';

test('state machine accepts legal transitions and rejects illegal transitions', () => {
  let task = createTask({ id:'x', title:'x', goal:'g' });
  task = transition(task, 'active'); task = transition(task, 'waiting'); task = transition(task, 'active');
  assert.throws(() => transition(task, 'queued'), /Illegal transition/);
});

test('decision chain verifies decision mirror, chain length, and head; tampering and truncation fail', () => {
  let task = createTask({ id:'x', title:'x', goal:'g' });
  task = logDecision(task, { text:'hold refund', reason:'receipt missing', citations:['RB-01'] });
  task = logDecision(task, 'notify lead');
  assert.equal(verifyChain(task), true);
  assert.equal(verifyChain({ ...task, decisions:[...task.decisions, 'unhashed'] }), false);
  assert.equal(verifyChain({ ...task, decisions:['changed', task.decisions[1]] }), false);
  assert.equal(verifyChain({ ...task, chain:task.chain.slice(0, 1) }), false);
  assert.equal(verifyChain({ ...task, chainHead:'wrong' }), false);
  const tampered = { ...task, chain:task.chain.map((entry, index) => index ? entry : { ...entry, decision:'changed' }) };
  assert.equal(verifyChain(tampered), false);
});

test('recall uses the newest version before filtering and keeps history', () => {
  let task = createTask({ id:'x', title:'x', goal:'g' });
  task = remember(task, { key:'status', value:'eligible old value', timestamp:1 });
  task = remember(task, { key:'status', value:'denied newest value', timestamp:2 });
  assert.deepEqual(recall(task, 'eligible'), []);
  const [latest] = recall(task, 'denied');
  assert.equal(latest.value, 'denied newest value');
  assert.equal(latest.history.length, 2);
});

test('plain string facts receive stable unique keys', () => {
  let task = createTask({ id:'x', title:'x', goal:'g' });
  task = remember(task, { key:'fact-10-2', value:'existing explicit key', timestamp:10 });
  task = remember(task, 'customer asked for a callback', 'call', 10);
  task = remember(task, 'customer asked for a callback', 'call', 10);
  assert.notEqual(task.facts[1].key, task.facts[2].key);
  assert.notEqual(task.facts[0].key, task.facts[1].key);
  assert.equal(recall(task).length, 3);
  assert.deepEqual(task.facts.slice(1).map(f => f.value), ['customer asked for a callback', 'customer asked for a callback']);
});

test('BM25 returns only positive-score documents', () => {
  assert.deepEqual(bm25Search([{ id:'a', text:'refund eligibility' }, { id:'b', text:'vendor outage' }], 'unrelated words'), []);
  assert.ok(bm25Search(RUNBOOK, 'refund eligibility').every(row => row.score > 0));
  const correct = EVAL_QUERIES.filter(q => bm25Search(RUNBOOK, q.query, 1)[0]?.id === q.expectId).length;
  assert.ok(correct >= 9, `${correct}/10`);
});

test('HTML escaping neutralizes all interpolated HTML metacharacters', () => {
  assert.equal(escapeHTML(`<img src=x onerror='alert("x")'>&`), '&lt;img src=x onerror=&#39;alert(&quot;x&quot;)&#39;&gt;&amp;');
  assert.equal(escapeHTML(null), '');
});

test('save/restore roundtrip survives later updates without mixing scenarios', () => {
  const storage = new Map();
  const adapter = { getItem:key => storage.get(key) ?? null, setItem:(key, value) => storage.set(key, value) };
  let task = createTask({ ...SCENARIOS[0], state:'active' });
  persistTask(adapter, `relaydesk:${task.id}`, task);
  task = completeStep(task, task.steps[0].id);
  task = remember(task, { key:'receipt', value:'verified', timestamp:5 });
  persistTask(adapter, `relaydesk:${task.id}`, task);
  const interrupted = { ...restoreTask(adapter, `relaydesk:${task.id}`), interrupted:true };
  persistTask(adapter, `relaydesk:${task.id}`, interrupted);
  let resumed = { ...restoreTask(adapter, `relaydesk:${task.id}`), interrupted:false };
  persistTask(adapter, `relaydesk:${task.id}`, resumed);
  resumed = completeStep(resumed, resumed.steps[1].id);
  persistTask(adapter, `relaydesk:${task.id}`, resumed);
  task = completeStep(task, task.steps[1].id);
  const restored = restoreTask(adapter, `relaydesk:${task.id}`);
  assert.deepEqual(restored, task);
  assert.equal(restoreTask(adapter, 'relaydesk:other'), null);
  const brief = resumeBrief(restored, recall(restored));
  assert.equal(brief.nextStepId, task.steps[2].id);
  assert.ok(brief.rememberedFacts.some(f => f.value === 'verified'));
});

test('evals assert exact next step and fact value and include roundtrip/tamper checks', () => {
  let task = createTask({ ...SCENARIOS[0], state:'active' });
  task = completeStep(task, task.steps[0].id);
  task = remember(task, { key:'receipt', value:'receipt confirmed', timestamp:20 });
  task = logDecision(task, { text:'hold for review', reason:'approval pending', citations:['RB-02'] });
  const checks = runEvals({ task, docs:RUNBOOK, queries:EVAL_QUERIES, expectedNextStepId:task.steps[1].id, expectedFactValue:'receipt confirmed' });
  assert.ok(checks.every(check => check.pass), checks.filter(check => !check.pass).map(check => check.name).join(', '));
  assert.equal(checks.find(check => check.name.startsWith('resume next step'))?.pass, true);
  assert.equal(checks.find(check => check.name.startsWith('remembered fact'))?.pass, true);
  assert.equal(checks.find(check => check.name === 'save/restore roundtrip')?.pass, true);
  assert.equal(checks.find(check => check.name === 'tampered chain rejected')?.pass, true);
  const wrongExpected = runEvals({ task, docs:RUNBOOK, queries:[], expectedNextStepId:'wrong-step', expectedFactValue:'wrong fact' });
  assert.equal(wrongExpected[0].pass, false);
  assert.equal(wrongExpected[1].pass, false);
});

test('evals report a clear failed check with no task', () => {
  const [check] = runEvals({ task:null, docs:RUNBOOK, queries:EVAL_QUERIES });
  assert.equal(check.pass, false);
  assert.match(check.detail, /Select or resume/);
});

test('percentile and benchmark math', () => {
  assert.equal(percentile([1,2,3,4,5], .5), 3);
  assert.equal(percentile([1,2,3,4,5], .95), 5);
  assert.deepEqual(benchStats([1,2,3]), { p50:2, p95:3, max:3 });
});

test('SSE parser keeps partial lines and parses delta events', () => {
  const first = parseSSEChunk('data: {"type":"response.output_text.', '');
  assert.equal(first.events.length, 0);
  const second = parseSSEChunk('delta","delta":"hello"}\n\n', first.carry);
  assert.equal(second.events[0].delta, 'hello');
});

test('Moss TTFT ignores empty deltas, returns on first non-empty delta, and aborts the stream', async () => {
  const ticks = [100, 127];
  let options; let url;
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":""}\n\n'));
    controller.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"ok"}\n\n'));
    controller.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"later"}\n\n'));
  } });
  const result = await measureMossTTFT({ projectId:'pid', projectKey:'secret', prompt:'hello', now:() => ticks.shift(), fetchFn:async (requestUrl, value) => { url = requestUrl; options = value; return new Response(stream, { status:200 }); } });
  assert.equal(result.ttftMs, 27);
  assert.equal(result.event.delta, 'ok');
  assert.equal(options.signal.aborted, true);
  assert.equal(options.headers.Authorization, 'Bearer pid:secret');
  assert.equal(url, 'https://inference.moss.dev/v1/responses');
  assert.deepEqual(JSON.parse(options.body), { model:'moss/fastlane-1', input:'hello', indexes:['relaydesk-runbook'], stream:true });
});

test('Moss TTFT stops waiting after the configured timeout', async () => {
  await assert.rejects(measureMossTTFT({ projectId:'pid', projectKey:'secret', prompt:'hello', timeoutMs:10, fetchFn:(_url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')), { once:true })) }), /timed out after 10 ms/);
});
