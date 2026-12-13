/* HARSH-AI chat bubble. Talks to the HARSH-AI server; no keys live here. */
function parseSSE(buffer) {
  const parts = buffer.split('\n\n');
  const rest = parts.pop();
  const events = [];
  for (const part of parts) {
    if (!part.startsWith('data:')) continue;
    const data = part.slice(5).trim();
    if (!data || data === '[DONE]') continue;
    if (data.startsWith('ERROR:')) {
      events.push({ error: data.slice(6).trim() });
      continue;
    }
    try {
      const token = JSON.parse(data).choices?.[0]?.delta?.content;
      if (token) events.push({ token });
    } catch (e) { /* skip malformed chunks */ }
  }
  return { events, rest };
}

async function waitForServer(fetchFn, url, { tries = 30, delay = 3000 } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      if ((await fetchFn(url)).ok) return true;
    } catch (e) { /* still asleep */ }
    if (i < tries - 1) await new Promise(r => setTimeout(r, delay));
  }
  return false;
}

function plainText(text) {
  return text
    .replace(/\*\*|`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)');
}

function startChat() {
  const api = window.HARSH_AI_URL || 'https://harsh-ai-p7my.onrender.com';
  const root = document.createElement('div');
  root.className = 'hc';
  root.innerHTML = `
    <section class="hc-panel" role="dialog" aria-label="Chat with HARSH-AI" hidden>
      <header><div><b>HARSH-AI</b><small class="hc-status" aria-live="polite"></small></div>
        <button type="button" class="hc-close" aria-label="Close chat">✕</button></header>
      <div class="hc-log" aria-live="polite"></div>
      <div class="hc-chips"></div>
      <form><input maxlength="1000" placeholder="Ask about Harsh…" aria-label="Your message" autocomplete="off">
        <button type="submit">Send</button></form>
      <p class="hc-note">AI answers can be wrong. Don't share private information.</p>
    </section>
    <button type="button" class="hc-bubble" aria-label="Open chat" aria-expanded="false">💬</button>`;
  document.body.appendChild(root);

  const $ = s => root.querySelector(s);
  const panel = $('.hc-panel'), bubble = $('.hc-bubble'), log = $('.hc-log'),
    status = $('.hc-status'), chips = $('.hc-chips'), form = $('form'),
    input = $('input'), send = $('form button');
  const history = [];
  let ready = null, busy = false;

  function add(role, text) {
    const el = document.createElement('div');
    el.className = 'hc-msg hc-' + role;
    el.textContent = text;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function wake() {
    if (!ready) {
      status.textContent = 'Waking up… this can take a minute';
      ready = waitForServer(u => fetch(u, { cache: 'no-store' }), api + '/health').then(ok => {
        status.textContent = ok ? 'Online' : 'Offline. Try again later';
        if (!ok) ready = null;
        return ok;
      });
    }
    return ready;
  }

  function setOpen(open) {
    panel.hidden = !open;
    bubble.setAttribute('aria-expanded', String(open));
    if (open) { wake(); input.focus(); } else bubble.focus();
  }

  async function ask(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true;
    send.disabled = true;
    chips.hidden = true;
    input.value = '';
    add('user', text);
    history.push({ role: 'user', content: text });
    const out = add('assistant', '…');
    let answer = '', error = '';
    try {
      if (!(await wake())) throw new Error('The chat is offline right now. Email hello@harshnagar.me instead.');
      const res = await fetch(api + '/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-10) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body.detail === 'string' ? body.detail : 'Something went wrong. Please try again.');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const parsed = parseSSE(buffer + decoder.decode(value, { stream: true }));
        buffer = parsed.rest;
        for (const e of parsed.events) {
          if (e.error) error = e.error;
          else { answer += e.token; out.textContent = plainText(answer); log.scrollTop = log.scrollHeight; }
        }
      }
    } catch (e) {
      error = e instanceof TypeError ? 'Could not reach the chat. Please try again.' : e.message;
    }
    if (answer) history.push({ role: 'assistant', content: answer });
    else history.pop();
    if (error || !answer) out.textContent = (answer ? plainText(answer) + '\n\n' : '') + (error || 'No reply. Please try again.');
    busy = false;
    send.disabled = false;
  }

  add('assistant', "Hi! Ask me about Harsh's projects, skills or how to get in touch.");
  ['What has Harsh built?', 'What is the tech stack?', 'How do I contact Harsh?'].forEach(q => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.textContent = q;
    chip.addEventListener('click', () => ask(q));
    chips.appendChild(chip);
  });
  bubble.addEventListener('click', () => setOpen(panel.hidden));
  $('.hc-close').addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
}

if (typeof module !== 'undefined') module.exports = { parseSSE, waitForServer, plainText };
else startChat();
