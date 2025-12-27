async function submitEvent() {
  const textArea = document.getElementById('event-input');
  const simulateCheckbox = document.getElementById('simulate-checkbox');
  const simulateMode = document.getElementById('simulate-mode');
  const msg = document.getElementById('submit-message');
  const btn = document.getElementById('send-btn');

  msg.textContent = '';
  msg.className = 'message';

  let parsed;
  try {
    parsed = JSON.parse(textArea.value);
  } catch (e) {
    msg.textContent = 'Invalid JSON: ' + e.message;
    msg.classList.add('error');
    return;
  }

  const params = new URLSearchParams();
  if (simulateCheckbox.checked) {
    params.set('simulateFailure', simulateMode.value || 'after_commit');
  }

  btn.disabled = true;
  try {
    const res = await fetch('/api/events' + (params.toString() ? `?${params.toString()}` : ''), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok) {
      msg.textContent = `Server response: ${data.status || 'ok'}`;
      msg.classList.add('ok');
      await Promise.all([refreshAggregates(), refreshEvents()]);
    } else {
      msg.textContent = `Request failed (${res.status}): ${data.error || data.errors?.join('; ') || 'see console'}`;
      msg.classList.add('error');
    }
  } catch (e) {
    console.error(e);
    msg.textContent = 'Network or server error: ' + e.message;
    msg.classList.add('error');
  } finally {
    btn.disabled = false;
  }
}

function isoFromLocalInput(val) {
  if (!val) return null;
  // Local datetime-local string (no timezone) -> assume UTC
  return val + ':00.000Z';
}

async function refreshAggregates() {
  const clientInput = document.getElementById('filter-client');
  const fromInput = document.getElementById('filter-from');
  const toInput = document.getElementById('filter-to');
  const tbody = document.querySelector('#aggregates-table tbody');

  const params = new URLSearchParams();
  if (clientInput.value.trim()) params.set('client_id', clientInput.value.trim());
  const fromIso = isoFromLocalInput(fromInput.value);
  const toIso = isoFromLocalInput(toInput.value);
  if (fromIso) params.set('from', fromIso);
  if (toIso) params.set('to', toIso);

  try {
    const res = await fetch('/api/aggregates' + (params.toString() ? `?${params.toString()}` : ''));
    const data = await res.json();
    tbody.innerHTML = '';
    (data.aggregates || []).forEach(row => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${row.client_id}</td><td>${row.metric}</td><td>${row.total_amount}</td><td>${row.count}</td>`;
      tbody.appendChild(tr);
    });
  } catch (e) {
    console.error('Error refreshing aggregates', e);
  }
}

function truncate(str, max = 80) {
  if (str.length <= max) return str;
  return str.slice(0, max - 1) + '…';
}

async function fetchEvents(status) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  params.set('limit', '100');
  const res = await fetch('/api/events?' + params.toString());
  const data = await res.json();
  return data.events || [];
}

async function refreshEvents() {
  try {
    const [processed, rejected] = await Promise.all([
      fetchEvents('processed'),
      fetchEvents('rejected'),
    ]);

    const processedBody = document.querySelector('#processed-table tbody');
    const rejectedBody = document.querySelector('#rejected-table tbody');
    const statsPill = document.getElementById('stats-pill');

    processedBody.innerHTML = '';
    rejectedBody.innerHTML = '';

    processed.forEach(ev => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${ev.id}</td><td>${ev.client_id}</td><td>${ev.metric}</td><td>${ev.amount}</td><td>${ev.timestamp}</td>`;
      processedBody.appendChild(tr);
    });

    rejected.forEach(ev => {
      let raw = ev.raw_event_json || '';
      try { raw = JSON.stringify(JSON.parse(raw)); } catch (_) {}
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${ev.id}</td><td>${ev.error || ''}</td><td><code>${truncate(raw)}</code></td>`;
      rejectedBody.appendChild(tr);
    });

    statsPill.textContent = `${processed.length} processed, ${rejected.length} rejected (latest)`;
  } catch (e) {
    console.error('Error refreshing events', e);
  }
}

function attachListeners() {
  document.getElementById('send-btn').addEventListener('click', submitEvent);
  document.getElementById('refresh-aggregates').addEventListener('click', refreshAggregates);
  document.getElementById('refresh-events').addEventListener('click', refreshEvents);
  document.getElementById('load-sample-btn').addEventListener('click', () => {
    document.getElementById('event-input').value = JSON.stringify({
      source: 'client_B',
      payload: { metric: 'signups', amount: '5', timestamp: '2024-02-01T12:00:00Z' },
    }, null, 2);
  });
}

attachListeners();
refreshAggregates();
refreshEvents();