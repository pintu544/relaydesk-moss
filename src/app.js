import { createTask, transition, completeStep, logDecision, remember, recall, bm25Search, resumeBrief, serialize, restore, persistTask, restoreTask, benchStats, runEvals, verifyChain } from './engine.js';
import { RUNBOOK, SCENARIOS, EVAL_QUERIES } from './data.js';
import { measureMossTTFT } from './moss.js';
import { escapeHTML as esc } from './html.js';

const $ = id => document.getElementById(id);
let task = null;
let crashed = false;
const scenario = id => SCENARIOS.find(s => s.id === id);
const storageKey = id => `relaydesk:${id}`;
function newTask(s) { let next = createTask({ id:s.id, title:s.title, goal:s.goal, steps:s.steps, facts:s.facts, decisions:[], state:'active' }); for (const decision of s.decisions) next = logDecision(next, { text:decision, reason:'Seeded scenario decision', citations:[] }); return next; }
function saveTask() { if (!task) return false; try { persistTask(localStorage, storageKey(task.id), task); return true; } catch { $('task-message').textContent = 'Could not save this task in browser storage. Your current in-memory state is still available.'; $('task-message').className = 'result error'; return false; } }
function clearPanels() { $('eval-results').replaceChildren(); $('bench-result').textContent = ''; }
function loadScenario(s) {
  crashed = false;
  try { task = restoreTask(localStorage, storageKey(s.id)); }
  catch (error) { task = null; $('task-message').textContent = `Could not restore task: ${error.message}`; }
  if (!task) { task = newTask(s); saveTask(); }
  if (task?.interrupted) { task = null; crashed = true; }
  clearPanels();
  render();
}
function init() {
  $('scenario').innerHTML = SCENARIOS.map(s => `<option value="${esc(s.id)}">${esc(s.title)}</option>`).join('');
  $('decision-citation').innerHTML = `<option value="">No citation</option>${RUNBOOK.map(d => `<option value="${esc(d.id)}">${esc(d.id)} · ${esc(d.title)}</option>`).join('')}`;
  let initial = SCENARIOS[0];
  try { initial = scenario(localStorage.getItem('relaydesk:selected')) ?? initial; } catch {}
  $('scenario').value = initial.id;
  loadScenario(initial);
  search();
}
function render() {
  const selected = scenario($('scenario').value) ?? SCENARIOS[0];
  $('task-title').textContent = task?.title ?? selected.title;
  $('task-state').textContent = crashed ? 'INTERRUPTED' : (task?.state.toUpperCase() ?? 'UNAVAILABLE');
  $('task-goal').textContent = task?.goal ?? selected.goal;
  $('steps').innerHTML = task?.steps.map(s => `<li><input type="checkbox" id="${esc(s.id)}" ${s.status === 'done' ? 'checked' : ''} disabled><label class="${s.status === 'done' ? 'done' : ''}" for="${esc(s.id)}">${esc(s.text)}</label></li>`).join('') ?? '';
  $('crash').classList.toggle('visible', crashed);
  const doneCount = task?.steps.filter(s => s.status === 'done').length ?? 0;
  const suggest = !crashed && task && selected.interruptedAfter > 0 && doneCount >= selected.interruptedAfter;
  $('interrupt-suggestion').classList.toggle('visible', Boolean(suggest));
  $('advance').disabled = !task || crashed || !task.steps.some(s => s.status !== 'done') || task.state !== 'active';
  $('interrupt').disabled = !task || crashed;
  $('resume').disabled = !crashed;
  $('wait').disabled = !task || crashed || !['active', 'waiting'].includes(task.state);
  $('wait').textContent = task?.state === 'waiting' ? 'Continue' : 'Wait';
  $('escalate').disabled = !task || crashed || !['active', 'waiting'].includes(task.state);
  $('log-decision').disabled = !task || crashed;
  $('add-fact').disabled = !task || crashed;
  $('eval').disabled = !task || crashed;
  $('bench').disabled = !task || crashed;
  $('decision-text').disabled = !task || crashed;
  $('decision-reason').disabled = !task || crashed;
  $('decision-citation').disabled = !task || crashed;
  $('fact-key').disabled = !task || crashed;
  $('fact-value').disabled = !task || crashed;
  $('fact-source').disabled = !task || crashed;
  if (!task) {
    $('brief').textContent = crashed ? 'In-memory task state was cleared. Resume restores the saved ledger.' : 'No task is available.';
    $('timeline').innerHTML = crashed ? '<li>Task interrupted. Resume to restore the saved decision history.</li>' : '<li>No decisions recorded.</li>';
    $('chain-state').textContent = 'No active task';
    $('facts').replaceChildren();
    $('bench-result').textContent = 'Resume a task before running the bench.';
    $('eval-results').innerHTML = '<li class="eval-fail">Resume a task before evaluating.</li>';
    return;
  }
  const brief = resumeBrief(task, recall(task));
  $('brief').innerHTML = `<dl><dt>Goal</dt><dd>${esc(brief.goal)}</dd><dt>Completed</dt><dd>${brief.doneSteps.length ? brief.doneSteps.map(esc).join('; ') : 'None yet'}</dd><dt>Open decision</dt><dd>${esc(typeof brief.openDecision === 'object' ? brief.openDecision.text : brief.openDecision ?? 'None')}</dd><dt>Next action</dt><dd>${esc(brief.nextAction)}</dd></dl>`;
  $('timeline').innerHTML = task.chain.map(d => { const decision = typeof d.decision === 'object' ? d.decision : { text:d.decision }; const citations = (decision.citations ?? []).map(id => `<span>${esc(id)}</span>`).join(', '); return `<li><time>Entry ${esc(d.sequence)}</time><br><strong>${esc(decision.text)}</strong>${decision.reason ? `<br><small>Reason: ${esc(decision.reason)}</small>` : ''}${citations ? `<br><small>Citations: ${citations}</small>` : ''}</li>`; }).join('') || '<li>No decisions recorded.</li>';
  $('chain-state').textContent = `FNV hash chain (non-crypto demo) ${verifyChain(task) ? 'verified' : 'invalid'} · ${esc(task.chain.length)} entries`;
  $('facts').innerHTML = recall(task).map(f => `<li><strong>${esc(f.key)}:</strong> ${esc(f.value ?? f.text)} <small>· ${esc(f.source ?? 'unknown source')}</small>${f.history?.length > 1 ? `<small> · ${esc(f.history.length)} versions; newest shown</small>` : ''}</li>`).join('') || '<li>No facts recorded.</li>';
}
function search() {
  const q = $('query').value || 'refund eligibility';
  const start = performance.now();
  const found = bm25Search(RUNBOOK, q, 5);
  $('search-time').textContent = `Search time: ${(performance.now() - start).toFixed(2)} ms · local BM25`;
  $('search-results').innerHTML = found.map(r => { const d = RUNBOOK.find(x => x.id === r.id); return `<li><strong>${esc(d.id)}</strong> ${esc(d.title)}<br><small>${esc(d.text)}</small></li>`; }).join('') || '<li>No matching clauses.</li>';
}

$('scenario').addEventListener('change', e => { const selected = scenario(e.target.value); if (selected) { try { localStorage.setItem('relaydesk:selected', selected.id); } catch {} loadScenario(selected); } });
$('query').addEventListener('input', search);
$('advance').addEventListener('click', () => {
  try { const next = task?.steps.find(s => s.status !== 'done'); if (!next) return; const previous = task; task = completeStep(task, next.id); if (!task.steps.some(s => s.status !== 'done')) task = transition(task, 'done'); if (!saveTask()) { task = previous; render(); return; } $('task-message').textContent = `Completed: ${next.text}`; $('task-message').className = 'result good'; render(); }
  catch (error) { $('task-message').textContent = error.message; }
});
$('wait').addEventListener('click', () => { if (!task) return; try { const previous = task; const waiting = task.state !== 'waiting'; task = transition(task, waiting ? 'waiting' : 'active'); if (!saveTask()) { task = previous; render(); return; } $('task-message').textContent = waiting ? 'Task moved to waiting.' : 'Task is active again.'; $('task-message').className = 'result good'; render(); } catch (error) { $('task-message').textContent = error.message; } });
$('escalate').addEventListener('click', () => { if (!task) return; try { const previous = task; task = transition(task, 'escalated'); if (!saveTask()) { task = previous; render(); return; } $('task-message').textContent = 'Task escalated.'; $('task-message').className = 'result good'; render(); } catch (error) { $('task-message').textContent = error.message; } });
$('interrupt').addEventListener('click', () => {
  if (!task) return;
  const previous = task;
  task = { ...task, interrupted:true };
  if (!saveTask()) { task = previous; render(); return; }
  task = null; crashed = true; clearPanels(); render();
  $('task-message').textContent = 'Serialized ledger saved in this browser only.';
});
$('resume').addEventListener('click', () => {
  if (!crashed) return;
  const selected = scenario($('scenario').value);
  try { const saved = restoreTask(localStorage, storageKey(selected.id)); if (!saved?.interrupted) throw new Error('No interrupted task is saved for this scenario.'); task = { ...saved, interrupted:false }; crashed = false; if (!saveTask()) { task = null; crashed = true; render(); return; } render(); $('task-message').textContent = `Resumed. Next: ${resumeBrief(task, recall(task)).nextAction}`; $('task-message').className = 'result good'; }
  catch (error) { $('task-message').textContent = `Could not resume task: ${error.message}`; $('task-message').className = 'result error'; }
});
$('decision-form').addEventListener('submit', e => {
  e.preventDefault(); if (!task) return;
  const text = $('decision-text').value.trim(); const reason = $('decision-reason').value.trim();
  if (!text || !reason) return;
  const citation = $('decision-citation').value;
  const previous = task; task = logDecision(task, { text, reason, citations:citation ? [citation] : [] }); if (!saveTask()) { task = previous; render(); return; }
  e.currentTarget.reset(); $('task-message').textContent = 'Decision saved to the task ledger.'; $('task-message').className = 'result good'; render();
});
$('fact-form').addEventListener('submit', e => {
  e.preventDefault(); if (!task) return;
  const key = $('fact-key').value.trim(); const value = $('fact-value').value.trim();
  if (!key || !value) return;
  const previous = task; task = remember(task, { key, value, source:$('fact-source').value.trim() || 'operator' }); if (!saveTask()) { task = previous; render(); return; }
  e.currentTarget.reset(); $('task-message').textContent = 'Fact saved to task memory.'; $('task-message').className = 'result good'; render();
});
$('bench').addEventListener('click', () => {
  if (!task) { $('bench-result').textContent = 'Select or resume a task before running the bench.'; return; }
  const times = [];
  for (let i = 0; i < 200; i++) { const t = performance.now(); bm25Search(RUNBOOK, 'vendor outage incident recovery', 5); const restored = restore(serialize(task)); resumeBrief(restored, recall(restored)); times.push(performance.now() - t); }
  const s = benchStats(times); $('bench-result').textContent = `200 retrieval + restore + resume ops · p50 ${s.p50.toFixed(3)} ms · p95 ${s.p95.toFixed(3)} ms · max ${s.max.toFixed(3)} ms (local)`;
});
$('eval').addEventListener('click', () => {
  if (!task) { $('eval-results').innerHTML = '<li class="eval-fail">Select or resume a task before evaluating.</li>'; return; }
  const checks = runEvals({ task, docs:RUNBOOK, queries:EVAL_QUERIES });
  $('eval-results').innerHTML = checks.map(c => `<li class="${c.pass ? 'eval-pass' : 'eval-fail'}">${c.pass ? 'PASS' : 'FAIL'} · ${esc(c.name)}</li>`).join('');
});
$('moss').addEventListener('click', async () => {
  const target = $('moss-result'); const button = $('moss');
  target.textContent = 'Connecting to Moss…'; target.className = 'result'; button.disabled = true;
  try { const prompt = $('query').value || 'Summarize relevant runbook guidance for the active task.'; const result = await measureMossTTFT({ projectId:$('project-id').value, projectKey:$('project-key').value, prompt }); target.textContent = `Live Moss TTFT: ${result.ttftMs.toFixed(1)} ms`; target.className = 'result good'; }
  catch (error) { target.textContent = error.message; target.className = 'result error'; }
  finally { button.disabled = false; }
});

init();
