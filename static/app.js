'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const state = { view: 'graph', selected: null, searchOffset: 0, graphFocus: '', graphRequest: 0, detailRequest: 0, searchRequest: 0, lists: {}, relation: '', relatedOffset: 0 };
const kinds = { monument: 'Monument', place: 'Place', person: 'Person', architecture: 'Architecture', organization: 'Organization', deity: 'Deity', tradition: 'Tradition', dynasty: 'Dynasty', topic: 'Topic', document: 'Document', transcript: 'Transcript', passage: 'Passage', event: 'Event', reference: 'Reference', photo: 'Photo', video: 'Video', archive: 'Archive', statement: 'Source statement', source_group: 'Source group' };
const colors = { monument: '#247561', place: '#607fb1', architecture: '#bd8550', person: '#8b70ab', tradition: '#8b70ab', deity: '#ae799a', organization: '#64969d', dynasty: '#8e79a6', topic: '#a29757', passage: '#a5b3ac', document: '#7c9284', transcript: '#7c9284', reference: '#7c9284', event: '#9a895f', photo: '#688f94', video: '#688f94', archive: '#247561', statement: '#8b9d70', source_group: '#638c80' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const human = value => String(value).replaceAll('_', ' ');
const number = value => Number(value).toLocaleString();
const badge = node => `<span class="kind-badge">${esc(kinds[node.kind] || node.kind)}</span>`;
const archiveURL = path => '/archive/' + path.split('/').map(encodeURIComponent).join('/');
const safeURL = value => { try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } };
const externalLink = (url, label, cls = 'button') => safeURL(url) ? `<a class="${cls}" href="${esc(safeURL(url))}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : '';
const savedArchive = BrowserArchive.load();

async function prepareOfflineApp() {
  const archive = await savedArchive;
  if (!archive) return;
  try {
    if (!archive.persisted) {
      $('.sidebar-bottom').innerHTML = '<span class="local-indicator"></span>Archive loaded in this tab';
      return;
    }
    const dataCache = await caches.open('maladevi-archive-v1');
    await dataCache.put('/api/inventory', new Response(JSON.stringify(archive.data.inventory || []), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
    if ('serviceWorker' in navigator) {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    }
    $('.sidebar-bottom').innerHTML = '<span class="local-indicator"></span>Saved archive · ready offline';
  } catch (error) { console.warn('Offline app shell was not cached:', error); }
}

async function api(route, params = {}) {
  if (route !== 'health') {
    const archive = await savedArchive;
    if (archive) {
      $('#connection-status').classList.add('hidden');
      return archive.query(route, params);
    }
  }
  let response;
  try {
    response = await fetch('/api/' + route + '?' + new URLSearchParams(params), { signal: AbortSignal.timeout(15000) });
  } catch (error) {
    $('#connection-status').classList.remove('hidden');
    throw new Error('The local server is offline. Open start.bat, then click Reconnect.');
  }
  $('#connection-status').classList.add('hidden');
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'Request failed');
  return value;
}
function toast(message) { $('#toast').textContent = message; $('#toast').classList.remove('hidden'); clearTimeout(state.toastTimer); state.toastTimer = setTimeout(() => $('#toast').classList.add('hidden'), 6000); }
function run(promise) { promise.catch(error => { console.error(error); toast(error.message); }); }
function bindNodeLinks(root) { $$('[data-node]', root).forEach(button => button.addEventListener('click', () => run(selectNode(button.dataset.node)))); }
function setInspectorPanel(panel, open = true) {
  state.inspectorPanel = panel;
  if (open) $('.workspace').classList.remove('no-inspector');
  $('#chat-panel').classList.toggle('hidden', panel !== 'chat');
  $('#detail').classList.toggle('hidden', panel === 'chat');
  $('#inspector').classList.toggle('chat-open', panel === 'chat');
  for (const name of ['chat', 'details']) {
    $('#panel-' + name).classList.toggle('active', panel === name);
    $('#panel-' + name).setAttribute('aria-selected', String(panel === name));
  }
}

async function initializeChat() {
  state.chatTurns = []; state.chatResults = new Map(); state.chatEngine = 'pending';
  const archive = await savedArchive;
  if (!archive) { $('#chat-status').textContent = 'Start the local app to load the archive.'; $('#chat-send').disabled = true; return; }
  state.chatRetrieval = new ArchiveRetrieval(archive);
  $('#chat-status').textContent = 'Source search is ready.';
  await refreshChatConnection(true);
}

async function refreshChatConnection(initial = false) {
  try {
    const response = await fetch('/api/chat/status', { signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error();
    const settings = await response.json(); state.chatSettings = settings; state.chatOffline = false;
    const name = settings.provider_name || 'AI';
    state.chatEngine = settings.configured ? settings.provider : 'pending';
    // Every question goes to the AI when one is configured; quoted sources are only the fallback.
    $('#chat-engine').textContent = settings.configured ? 'Detailed AI answers · ' + name : (settings.public ? 'AI answers unavailable · quoted sources' : 'AI not connected · quoted sources');
    $('#chat-engine').title = settings.configured ? name + ' · ' + settings.model : '';
    $('#chat-settings').hidden = Boolean(settings.public);
    $('#chat-settings').textContent = settings.configured ? name + ' settings' : 'Connect AI';
    $('#chat-status').textContent = settings.configured ? name + ' · ' + settings.model : (settings.public ? 'Source search is ready.' : 'Connect an AI provider for written answers.');
  } catch {
    state.chatEngine = 'pending'; state.chatOffline = true;
    $('#chat-engine').textContent = 'App server stopped · quoted sources';
    $('#chat-status').textContent = 'Offline source search is ready. Start the server for AI answers.';
  }
}

function chatProvider(id) {
  return state.chatSettings?.providers?.find(provider => provider.id === id) || { id, name: id === 'cohere' ? 'Cohere' : 'Packet.ai', models: [] };
}

function showChatProvider() {
  const provider = chatProvider($('#chat-provider').value);
  const saved = state.chatSettings?.provider === provider.id;
  $$('.chat-provider-name').forEach(label => { label.textContent = provider.name; });
  $('#chat-model-options').replaceChildren(...provider.models.map(model => Object.assign(document.createElement('option'), { value: model })));
  if (!saved || !$('#chat-model').value) $('#chat-model').value = saved && state.chatSettings.model ? state.chatSettings.model : provider.models[0] || '';
  const keep = saved && state.chatSettings.has_key;
  $('#chat-key').required = !keep;
  $('#chat-key').placeholder = keep ? 'Leave blank to keep the saved key' : 'Paste your ' + provider.name + ' key';
}

async function openChatSettings() {
  await refreshChatConnection();
  $('#chat-provider').value = state.chatSettings?.provider || 'packet';
  $('#chat-model').value = state.chatSettings?.model || '';
  $('#chat-key').value = '';
  showChatProvider();
  $('#chat-settings-status').textContent = '';
  $('#chat-settings-dialog').showModal();
}

async function saveChatSettings(event) {
  event.preventDefault(); $('#save-chat-settings').disabled = true;
  const name = chatProvider($('#chat-provider').value).name;
  try {
    const response = await fetch('/api/chat/config', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: $('#chat-provider').value, model: $('#chat-model').value.trim(), api_key: $('#chat-key').value.trim() }), signal: AbortSignal.timeout(8000) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Could not save the connection.');
    $('#chat-key').value = ''; $('#chat-settings-dialog').close();
    await refreshChatConnection(true); toast(name + ' settings saved. Ask a question to test the connection.');
  } catch (error) { $('#chat-settings-status').textContent = error.message || 'Start the local server to save ' + name + ' settings.'; }
  finally { $('#save-chat-settings').disabled = false; }
}

// A Wikimedia thumbnail (330 px, or 960 px for the guide) instead of the multi-megabyte original, when hosted there.
function photoPreviewURL(meta, width = 330) {
  if (meta.local_file) return archiveURL(meta.local_file);
  const source = safeURL(meta.source_url);
  const commons = source.match(/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+\.(?:jpe?g|png|webp))(?:[/?#]|$)/i);
  return commons ? `https://upload.wikimedia.org/wikipedia/commons/thumb/${commons[1]}/${commons[2]}/${commons[3]}/${width}px-${commons[3]}` : source;
}

function videoRowHTML(video) {
  const url = safeURL(video.meta.url), moment = video.moment;
  const at = moment && url && Number.isFinite(moment.seconds) ? url + (url.includes('?') ? '&' : '?') + 't=' + moment.seconds + 's' : '';
  const thumb = video.meta.thumbnail ? archiveURL(video.meta.thumbnail) : /^[\w-]{11}$/.test(video.meta.video_id || '') ? `https://i.ytimg.com/vi/${video.meta.video_id}/mqdefault.jpg` : '';
  const details = [video.meta.channel, video.meta.duration_hhmmss].filter(Boolean).join(' · ');
  return `<article class="chat-video"><button class="chat-video-thumb" data-node="${esc(video.id)}" aria-label="Open video record: ${esc(video.label)}">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}<span aria-hidden="true">▶</span></button><div class="chat-video-body"><button class="chat-video-title" data-node="${esc(video.id)}">${esc(video.label)}</button>${details ? `<small>${esc(details)}</small>` : ''}${moment ? `<p class="quote">“${esc(moment.excerpt)}”</p>` : ''}<div class="chat-video-actions">${at ? externalLink(at, '▶ Watch at ' + moment.timestamp) : externalLink(url, '▶ Watch on YouTube')}${moment ? `<button class="button quiet" data-node="${esc(moment.id)}">Read transcript</button>` : ''}</div></div></article>`;
}

function chatMediaHTML(media) {
  if (!media || (!media.photos.length && !media.videos.length)) return '';
  const visible = 6;
  const photos = media.photos.map((photo, i) => {
    const preview = photoPreviewURL(photo.meta), original = safeURL(photo.meta.source_url);
    const credit = [photo.meta.author, photo.meta.license].filter(Boolean).join(' · ');
    return `<figure class="chat-photo${i >= visible ? ' hidden' : ''}"><button data-node="${esc(photo.id)}" title="${esc(photo.label)}" aria-label="Open photo record: ${esc(photo.label)}">${preview ? `<img src="${esc(preview)}" data-fallback="${esc(original !== preview ? original : '')}" alt="${esc(photo.label)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : '<span class="chat-media-missing">No image link</span>'}</button><figcaption>${esc(photo.label)}</figcaption>${credit ? `<small title="${esc(credit)}">${esc(credit)}</small>` : ''}</figure>`;
  }).join('');
  const videos = media.videos.map(videoRowHTML).join('');
  const count = (shown, total, noun) => `${shown}${total > shown ? ' of ' + total : ''} matching ${noun}${total === 1 ? '' : 's'}`;
  return `<section class="chat-media" aria-label="Photos and videos for this question">
    ${photos ? `<div class="chat-media-heading"><h4>Photos</h4><span>${count(media.photos.length, media.photoCount, 'photo')}</span></div><div class="chat-photos">${photos}</div>${media.photos.length > visible ? `<button class="button quiet full" data-more-photos>Show ${media.photos.length - visible} more photos</button>` : ''}` : ''}
    ${videos ? `<div class="chat-media-heading"><h4>Videos</h4><span>${count(media.videos.length, media.videoCount, 'video')}</span></div><div class="chat-videos">${videos}</div>` : ''}
    <p class="chat-media-note">Chosen from catalog captions, video details and transcripts. The images and videos were not analyzed. Previews load from their source sites.</p></section>`;
}

function bindChatMedia(root) {
  $$('.chat-photo img, .chat-video-thumb img, .guide-photo img, .guide-thumb img', root).forEach(img => img.addEventListener('error', () => {
    // Try the original file once, then show a plain placeholder.
    if (img.dataset.fallback) { const fallback = img.dataset.fallback; img.dataset.fallback = ''; img.src = fallback; return; }
    if (img.closest('.chat-video-thumb')) { img.remove(); return; }
    img.replaceWith(Object.assign(document.createElement('span'), { className: 'chat-media-missing', textContent: 'Image unavailable · open the record for its source link' }));
  }));
  $('[data-more-photos]', root)?.addEventListener('click', event => {
    $$('.chat-photo.hidden', root).forEach(figure => figure.classList.remove('hidden'));
    event.currentTarget.remove();
  });
}

// The no-AI answer: cited sentences from the matching sources, then topics to continue with.
function chatGuideHTML(result, aiFailed = false) {
  const { points, topics } = state.chatRetrieval.summarize(result, { limit: 10, perSource: 2 });
  if (!points.length) return '';
  const hint = aiFailed ? 'Shown because the AI answer could not be completed; ask again to retry.'
    : state.chatOffline ? 'The app server is not running, so the AI could not answer. Double-click start.bat, then ask again.'
    : state.chatSettings?.public ? '' : 'Connect an AI provider for a written answer.';
  const short = label => label.split(/ · | \/ /)[0];
  return `<h3>What the archive says</h3><p class="chat-guide-note">Sentences quoted from the ${result.evidence.length} matching sources, not AI-written. ${hint}</p>
    <ul>${points.map(point => `<li>${esc(point.text)} [${point.number}]</li>`).join('')}</ul>
    ${topics.length ? `<h3>Explore next</h3><div class="chat-topics">${topics.map(topic => `<button class="chat-topic" data-ask="${esc('Tell me about ' + short(topic.label))}">${esc(short(topic.label))}</button>`).join('')}</div>` : ''}`;
}

// Turns an answer's final list of questions ("Ask next") into buttons that ask them.
function bindChatFollowUps(root) {
  for (const list of $$('.chat-answer ul, .chat-answer ol', root)) {
    const heading = list.previousElementSibling, items = [...list.children];
    if (!heading || !/^H[2-6]$/.test(heading.tagName) || !items.length || !items.every(item => /[?？]\s*$/.test(item.textContent))) continue;
    list.classList.add('chat-follow-ups');
    for (const item of items) {
      const button = Object.assign(document.createElement('button'), { className: 'chat-topic', textContent: item.textContent.trim() });
      button.dataset.ask = item.textContent.trim(); item.replaceChildren(button);
    }
  }
  $$('[data-ask]', root).forEach(button => button.addEventListener('click', () => {
    if (state.chatBusy) return;
    run(sendChat(null, button.dataset.ask));
  }));
}

function bindChatCitations(root, result) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('a,button,code,pre')) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.textContent; const pattern = /\[(\d+)\]/g;
    let match, start = 0; const fragment = document.createDocumentFragment(); let changed = false;
    while ((match = pattern.exec(text))) {
      const source = result.evidence[Number(match[1]) - 1]; if (!source) continue;
      fragment.append(text.slice(start, match.index));
      const button = document.createElement('button'); button.className = 'chat-citation'; button.dataset.node = source.id;
      button.textContent = '[' + match[1] + ']'; button.title = source.label; fragment.append(button);
      start = pattern.lastIndex; changed = true;
    }
    if (changed) { fragment.append(text.slice(start)); node.replaceWith(fragment); }
  }
}

function appendChatMessage(role, content) {
  $('.chat-welcome')?.remove();
  const message = document.createElement('article'); message.className = 'chat-message ' + role;
  message.innerHTML = `<div class="chat-message-role">${role === 'user' ? 'You' : 'Archive'}</div><div class="chat-message-body">${content}</div>`;
  $('#chat-messages').append(message);
  $('#chat-messages').scrollTop = $('#chat-messages').scrollHeight;
  return message;
}

async function sendChat(event) {
  event?.preventDefault();
  const question = $('#chat-input').value.trim();
  if (!question || state.chatBusy || !state.chatRetrieval) return;
  state.chatBusy = true; $('#chat-send').disabled = true; $('#chat-input').value = '';
  // The page may have opened while the app server was stopped; check again before every question.
  if (state.chatEngine === 'pending') await refreshChatConnection();
  const useAI = state.chatEngine !== 'pending';
  appendChatMessage('user', `<p>${esc(question)}</p>`);
  const pending = appendChatMessage('assistant', '<p class="secondary">Searching the archive…</p>');
  try {
    const previous = state.chatTurns.at(-1)?.entityIds || [];
    // Ten sources give the AI enough material for a long answer.
    const result = state.chatRetrieval.retrieve(question, { contextEntities: previous, contextQuestion: state.chatTurns.at(-1)?.contextQuestion, limit: 10 });
    // Draw the question's graph straight away, before any AI answer arrives. Back restores the previous graph.
    if (result.evidence.length && $('#chat-auto-graph').checked) showQuestionGraph(result);
    let answer = '', answerNote = '';
    let providerFailed = false;
    if (useAI && result.evidence.length) {
      try {
      $('.chat-message-body', pending).innerHTML = '<p class="secondary">Writing a detailed answer with ' + esc(state.chatSettings?.provider_name || 'AI') + ' from ' + result.evidence.length + ' archive sources… This usually takes 30–60 seconds.</p>';
      const history = state.chatTurns.slice(-4).filter(turn => turn.answer).map(turn => ({ question: turn.question.slice(0, 2000), answer: turn.answer.slice(0, 6000) }));
      const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, source_ids: result.evidence.map(item => item.id), history, style: 'detailed' }), signal: AbortSignal.timeout(150000) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'The chat request failed.');
      answer = payload.answer;
      // Python citation offsets count Unicode code points; Array.from preserves them.
      const points = Array.from(answer); const marks = new Map();
      for (const citation of payload.citations || []) {
        const numbers = marks.get(citation.end) || new Set();
        for (const id of citation.source_ids || []) { const index = result.evidence.findIndex(item => item.id === id); if (index >= 0) numbers.add(index + 1); }
        marks.set(citation.end, numbers);
      }
      for (const [end, numbers] of [...marks].sort((a, b) => b[0] - a[0])) points.splice(end, 0, ' ' + [...numbers].sort((a, b) => a - b).map(n => '[' + n + ']').join(''));
      answer = points.join('');
      if (payload.truncated) answerNote = 'The answer reached the length limit. Ask a narrower follow-up.';
      if (payload.fallback_from) answerNote = (answerNote + ` Written by ${payload.model} because ${payload.fallback_from} was unavailable.`).trim();
      } catch (error) {
        providerFailed = true;
        answerNote = (error instanceof TypeError ? 'Could not reach the local chat server.' : error.message) + ' You can still read the sources and view their graph.';
      }
    }
    if (!result.evidence.length) answer = 'I could not find supporting passages in this archive. Check the spelling, or try a specific name, architectural feature, event, or phrase.';
    const spelling = result.corrections?.length ? `<p class="chat-spelling">Searched for ${result.corrections.map(item => `<b>${esc(item.to)}</b> (you typed “${esc(item.from)}”)`).join(', ')}.</p>` : '';
    const resultId = String(state.chatTurns.length);
    state.chatResults.set(resultId, result);
    const guide = answer ? '' : chatGuideHTML(result, providerFailed);
    const responseText = answer ? SourceReader.render(answer) : guide || `<p>I found <strong>${result.evidence.length} relevant sources</strong>. Open a source to read its full context.</p>`;
    const sources = result.evidence.map((source, i) => `<article class="chat-source"><button class="chat-source-title" data-node="${esc(source.id)}"><b>${i + 1}</b><span>${esc(source.label)}</span></button><p>${esc(source.text.replace(/[#*`>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220))}…</p><small>${esc(source.meta.locator || source.meta.date_display || source.kind)}</small></article>`).join('');
    $('.chat-message-body', pending).innerHTML = `${spelling}<div class="reader-content chat-answer">${responseText}</div>${chatMediaHTML(result.media)}${result.evidence.length ? `<div class="chat-answer-actions"><button class="button primary" data-question-graph="${resultId}">View graph</button><span>${number(result.matchCount)} matching records</span></div><details class="chat-sources" ${answer || guide ? '' : 'open'}><summary>Sources (${result.evidence.length})</summary>${sources}</details>` : ''}`;
    if (answerNote) { const note = document.createElement('p'); note.className = 'secondary'; note.textContent = answerNote; $('.chat-answer', pending).append(note); }
    bindChatFollowUps(pending); bindChatCitations($('.chat-answer', pending), result); bindNodeLinks(pending); bindChatMedia(pending);
    $$('[data-question-graph]', pending).forEach(button => button.addEventListener('click', () => showQuestionGraph(state.chatResults.get(button.dataset.questionGraph))));
    state.chatTurns.push({ question, answer, entityIds: result.entityIds, contextQuestion: result.contextQuestion });
    $('#chat-status').textContent = providerFailed ? (state.chatSettings?.provider_name || 'AI') + ' unavailable · quoted sources shown.' : !useAI ? 'Quoted from the saved archive.' : 'Answer linked to archive sources.';
  } catch (error) {
    $('.chat-message-body', pending).innerHTML = `<p class="notice">${esc(error.message)}</p>`;
    $('#chat-status').textContent = 'Could not complete this request. Your graph is preserved.';
  } finally {
    state.chatBusy = false; $('#chat-send').disabled = false;
    const log = $('#chat-messages');
    log.scrollTo({ top: log.scrollTop + pending.getBoundingClientRect().top - log.getBoundingClientRect().top - 12, behavior: 'smooth' });
  }
}

function showQuestionGraph(result) {
  if (!result?.evidence.length) return;
  const graph = state.chatRetrieval.graph(result);
  rememberGraph('Show graph for: ' + result.question.slice(0, 70));
  exploration = new GraphModel(); exploration.reset(graph);
  openGroups = new Set(); branchFocus = null; hoveredNode = null; state.selected = null; state.readerGroup = null;
  state.graphQueryText = result.question;
  $('#graph-mode').value = 'overview'; state.currentGraphMode = 'overview';
  setView('graph'); setInspectorPanel('chat'); drawGraph(graph);
  toast('Graph updated from the sources matching your question.');
}
function setView(view) {
  state.view = view;
  $$('.view').forEach(el => el.classList.toggle('active', el.id === view + '-view'));
  $$('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.view === view));
  if (view === 'library') run(loadList('library', false));
  if (view === 'media') run(loadList('media', false));
  if (view === 'timeline') run(loadTimeline());
  if (view === 'coverage') renderCoverage();
}

async function doSearch(append = false) {
  const query = $('#search').value.trim(), kind = $('#kind-filter').value;
  const request = ++state.searchRequest;
  if (!append) state.searchOffset = 0;
  if (!query && !kind) { $('#search-results').replaceChildren(); $('#search-state').textContent = ''; $('#more-search').classList.add('hidden'); return; }
  $('#search-state').textContent = 'Searching…';
  const data = await api('search', { q: query, kind, limit: 20, offset: state.searchOffset });
  if (request !== state.searchRequest) return;
  if (!append) $('#search-results').replaceChildren();
  const fragment = document.createElement('div');
  fragment.innerHTML = data.items.map(node => `<button class="search-result" data-node="${esc(node.id)}">${esc(node.label)}<small>${esc(kinds[node.kind])}${node.meta.locator ? ' · ' + esc(node.meta.locator) : ''}</small></button>`).join('');
  bindNodeLinks(fragment);
  $('#search-results').append(...fragment.childNodes);
  state.searchOffset += data.items.length;
  $('#search-state').textContent = `${number(data.total)} results${data.total ? ' · ' + number(state.searchOffset) + ' shown' : ''}`;
  $('#more-search').classList.toggle('hidden', state.searchOffset >= data.total);
}

function card(node, media = false) {
  let top = '';
  if (media) {
    if (node.meta.thumbnail) top = `<img src="${esc(archiveURL(node.meta.thumbnail))}" alt="Archived thumbnail for ${esc(node.label)}" loading="lazy">`;
    else top = `<div class="media-placeholder"><span aria-hidden="true">${node.kind === 'video' ? '▷' : node.kind === 'transcript' ? '≋' : '▧'}</span>${node.kind === 'transcript' ? 'Local timestamped transcript' : 'Catalog record · external media'}</div>`;
  }
  return `<button class="content-card ${media ? 'media-card' : ''}" data-node="${esc(node.id)}">${top}<div class="card-body">${badge(node)}<h2>${esc(node.label)}</h2>${node.excerpt ? `<p>${esc(node.excerpt.slice(0, 190))}${node.excerpt.length > 190 ? '…' : ''}</p>` : ''}<div class="path">${esc(node.meta.locator || node.meta.date_display || node.meta.date || node.meta.upload_date || node.meta.path || '')}</div>${node.kind === 'video' ? `<p>${node.meta.local_transcript ? '✓ Local transcript' : 'No local transcript'}${node.meta.duration_hhmmss ? ' · ' + esc(node.meta.duration_hhmmss) : ''}</p>` : ''}</div></button>`;
}

async function loadList(name, append) {
  const kind = $('#' + name + '-kind').value;
  const list = state.lists[name] || { offset: 0, request: 0 };
  state.lists[name] = list;
  const request = ++list.request;
  if (!append) { list.offset = 0; $('#' + name + '-list').innerHTML = '<p class="empty">Loading archive records…</p>'; }
  const data = await api('search', { kind, limit: 24, offset: list.offset });
  if (request !== list.request) return;
  if (!append) $('#' + name + '-list').replaceChildren();
  const fragment = document.createElement('div');
  fragment.innerHTML = data.items.map(node => card(node, name === 'media')).join('');
  bindNodeLinks(fragment);
  $('#' + name + '-list').append(...fragment.childNodes);
  list.offset += data.items.length;
  $('#' + name + '-total').textContent = `${number(data.total)} records · ${number(list.offset)} shown`;
  $('#' + name + '-more').classList.toggle('hidden', list.offset >= data.total);
}

async function loadTimeline() {
  if (state.timelineLoaded) return;
  $('#timeline-list').innerHTML = '<p class="empty">Loading timeline…</p>';
  const data = await api('timeline');
  $('#timeline-list').innerHTML = data.items.map(node => `<article class="timeline-entry"><div class="timeline-date">${esc(node.meta.date_display)}</div><button class="content-card" data-node="${esc(node.id)}"><span class="secondary">${esc(node.meta.status)}</span><h2>${esc(node.label)}</h2><p>${esc(node.text.slice(0, 230))}…</p></button></article>`).join('');
  bindNodeLinks($('#timeline-list'));
  state.timelineLoaded = true;
}

function renderCoverage() {
  const s = state.summary;
  $('#coverage-content').innerHTML = `<div class="metrics">${[[s.nodes, 'Indexed nodes'], [s.edges, 'Graph connections'], [s.by_kind.passage, 'Source passages'], [s.explicit_assertions, 'Explicit factual relationships'], [s.by_kind.photo, 'Photo catalog records'], [s.by_kind.transcript, 'Local transcripts']].map(([v, label]) => `<div class="metric"><b>${number(v)}</b><span>${label}</span></div>`).join('')}</div>
  <div class="coverage-box"><h2>How to read this graph</h2><p><b>Solid factual edges</b> are a small, reviewed set of relationships, each backed by an exact source quote. <b>Dashed “mentions” edges</b> connect text or catalog captions to dictionary entities. They establish a textual mention, not a factual relationship between entities.</p><p>This is a provenance graph of the complete indexed archive with ${s.explicit_assertions} curated factual edges. It does not claim exhaustive semantic extraction. Open any entity’s connections to inspect all indexed mentions.</p><p>“Likely dedicated to” remains tentative. Conservation plans and supplied verification labels remain attributed archive claims. No external fact checking was performed.</p></div>
  <div class="coverage-box"><h2>Archive coverage</h2><table class="coverage-table"><tbody>${Object.entries(s.by_kind).map(([kind, count]) => `<tr><td>${esc(kinds[kind] || kind)}</td><td>${number(count)}</td></tr>`).join('')}</tbody></table><p>${number(s.source_files)} local source files fingerprinted with SHA-256. ${s.by_kind.document} documents and ${s.by_kind.transcript} transcripts have searchable passages. PDF and HTML renditions are indexed separately; repeated text can appear in results.</p><a class="button" href="/api/inventory" target="_blank">Inspect file inventory</a></div>
  <div class="coverage-box"><h2>Media availability</h2><p>${s.photo_files_local} original photo files and ${s.video_files_local} original video files are present. ${s.local_thumbnails} local thumbnails are available. Photo catalog captions and video descriptions are searchable. Transcripts link back to their videos and timestamped YouTube locations.</p><p>Image pixels, video frames, and audio have not been analyzed. Automatic transcripts may contain errors. A catalog link does not guarantee the remote media is still accessible.</p></div>
  <div class="coverage-box"><h2>Ingestion rules</h2><ul>${s.methodology.map(item => `<li>${esc(item)}</li>`).join('')}</ul><p>${s.extraction_warnings.length ? esc(JSON.stringify(s.extraction_warnings)) : 'No PDF pages without extractable text were encountered. OCR was not used; images and diagrams inside documents are not interpreted.'}</p><p>Last import: ${esc(new Date(s.built_at).toLocaleString())}</p><a class="button primary" href="/api/export" download>Download complete graph</a></div>`;
}

function metadataHTML(node) {
  const meta = node.meta;
  const fields = [['Location', meta.locator], ['Section', meta.heading], ['Date', meta.date_display || meta.date || meta.upload_date], ['Status', meta.status], ['Author', meta.author || meta.channel], ['Publisher', meta.publisher], ['Language', meta.language || meta.transcript_language], ['Duration', meta.duration_hhmmss], ['License', meta.license], ['Record', meta.record], ['Source file', meta.path]];
  return '<dl class="metadata">' + fields.filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => `<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`).join('') + '</dl>';
}

async function selectNode(id, cachedNode = null) {
  const request = ++state.detailRequest;
  setInspectorPanel('details');
  $('.workspace').classList.remove('no-inspector');
  $('#inspector').scrollTop = 0;
  if (state.view === 'graph' && !branchFocus && !state.restoringHistory) fitGraph();
  $('#detail').innerHTML = '<p class="secondary">Loading source evidence…</p>';
  let node;
  try { node = cachedNode || await api('node', { id }); }
  catch (error) {
    if (request === state.detailRequest) $('#detail').innerHTML = `<p class="notice">${esc(error.message)}</p>`;
    throw error;
  }
  if (request !== state.detailRequest) return;
  state.selected = node;
  updateExpansionButton();
  state.relation = '';
  state.relatedOffset = 0;
  highlightSelected();
  let note = '', actions = '', image = '';
  if (node.meta.path) {
    const page = node.meta.page ? '#page=' + node.meta.page : '';
    actions += `<a class="button" href="${esc(archiveURL(node.meta.path) + page)}" target="_blank" rel="noopener">Open source file</a>`;
  }
  if (node.meta.url) actions += externalLink(node.meta.url, node.kind === 'video' ? 'Watch on YouTube' : 'Open external source');
  if (node.kind === 'photo') {
    note = '<div class="notice">Catalog caption only. The image itself has not been analyzed. ' + (node.meta.local_file ? 'Original file available locally.' : 'Original photo is missing locally.') + '</div>';
    actions += externalLink(node.meta.page_url || node.meta.source_url, 'Photo source & attribution');
    if (node.meta.local_file) image = `<img class="detail-img" src="${esc(archiveURL(node.meta.local_file))}" alt="${esc(node.label)}">`;
    else if (safeURL(node.meta.source_url)) actions += '<button class="button" id="load-photo">Load external photo</button>';
  }
  if (node.kind === 'video') {
    note = `<div class="notice">${node.meta.local_file ? 'Video available locally.' : 'External video link only; no local video file.'} ${node.meta.local_transcript ? 'A local transcript is connected below.' : 'No local transcript is available.'} Video frames and audio have not been analyzed.</div>`;
    if (node.meta.thumbnail) image = `<img class="detail-img" src="${esc(archiveURL(node.meta.thumbnail))}" alt="Archived video thumbnail">`;
  }
  if (node.kind === 'event') note = `<div class="notice">${esc(node.meta.status_note)} Future plans retain their supplied status and may change.</div>`;
  if (node.kind === 'transcript' && node.meta.auto_generated) note = '<div class="notice">Automatically generated transcript. Read names, dates, and claims in their source context.</div>';
  if (node.kind === 'passage') {
    if (node.parent) actions += `<button class="button" data-node="${esc(node.parent.id)}">Open parent ${node.parent.kind === 'transcript' ? 'transcript' : 'document'}</button>`;
    if (node.video) {
      const url = safeURL(node.video.meta.url);
      if (url && node.meta.seconds !== null) actions += externalLink(url + '&t=' + node.meta.seconds + 's', 'Watch at ' + node.meta.timestamp);
    }
    if (node.meta.locator_type === 'extracted_text_lines') note = '<p class="secondary">Line numbers refer to extracted HTML text, not HTML source lines.</p>';
  }
  if (node.kind === 'statement') note = '<p class="secondary">A literal report-table entry. Its fields preserve the source wording. Inspect the supporting passage for context and qualifications.</p>';
  if (node.kind === 'reference') note = '<p class="secondary">Bibliographic metadata and description are supplied by the archive.</p>';
  const groupIndex = state.readerGroup?.indexOf(id) ?? -1;
  if (groupIndex < 0) state.readerGroup = null;
  const pager = state.readerGroup ? `<div class="reader-pager"><span>Passage ${groupIndex + 1} of ${state.readerGroup.length}</span><div><button id="reader-prev" class="button quiet" aria-label="Read previous passage" ${groupIndex === 0 ? 'disabled' : ''}>Previous</button><button id="reader-next" class="button quiet" aria-label="Read next passage" ${groupIndex === state.readerGroup.length - 1 ? 'disabled' : ''}>Next</button></div></div>` : '';
  const readerTitle = node.kind === 'passage' ? node.meta.locator || 'Source passage' : node.label;
  const sourceContext = node.kind === 'passage' && node.parent ? `<p class="reader-context" title="${esc(node.parent.label)}">${esc(node.parent.label)}</p>` : '';
  const summary = node.text ? `<article class="reader-content" aria-label="Source content">${SourceReader.render(node.text)}</article>` : '';
  $('#detail').innerHTML = `${pager}${badge(node)}<h2>${esc(readerTitle)}</h2>${sourceContext}${image}<div id="external-photo"></div>${note}${summary}<details class="source-details"><summary>Source details & citation</summary>${metadataHTML(node)}</details><div class="actions">${actions}<button class="button primary" id="explore-node">Explore connections</button></div>${node.passage_count ? `<p class="secondary">${number(node.passage_count)} indexed passages. Filter connections by “has passage” to read the entire source.</p>` : ''}<h3 class="connections-heading">Connected evidence</h3><select id="relation-filter" aria-label="Filter relationships"><option value="">All relationships (${number(node.connections.reduce((sum, item) => sum + item.count, 0))})</option>${node.connections.map(item => `<option value="${esc(item.relation)}">${esc(human(item.relation))} (${number(item.count)})</option>`).join('')}</select><div id="related-list"></div><button id="related-more" class="button full hidden">Load more connections</button>`;
  bindNodeLinks($('#detail'));
  $('#explore-node').addEventListener('click', () => { setView('graph'); run(expandNode(node.id)); });
  $('#relation-filter').addEventListener('change', () => { state.relation = $('#relation-filter').value; run(loadRelated(false)); });
  $('#related-more').addEventListener('click', () => run(loadRelated(true)));
  if ($('#reader-next')) {
    $('#reader-next').addEventListener('click', () => run(selectNode(state.readerGroup[groupIndex + 1])));
    $('#reader-prev').addEventListener('click', () => run(selectNode(state.readerGroup[groupIndex - 1])));
  }
  if ($('#load-photo')) $('#load-photo').addEventListener('click', () => {
    const img = document.createElement('img'); img.className = 'detail-img'; img.alt = node.label; img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => { img.remove(); toast('The source image could not be loaded. Use its source link.'); });
    img.src = safeURL(node.meta.source_url); $('#external-photo').replaceChildren(img); $('#load-photo').remove();
  });
  await loadRelated(false);
}

async function loadRelated(append) {
  const selected = state.selected;
  if (!selected) return;
  const request = (state.relatedRequest || 0) + 1;
  state.relatedRequest = request;
  $('#related-more').disabled = true;
  if (!append) state.relatedOffset = 0;
  const relation = state.relation;
  const data = await api('related', { id: selected.id, relation, limit: 20, offset: state.relatedOffset });
  if (!state.selected || state.selected.id !== selected.id || state.relation !== relation || request !== state.relatedRequest) return;
  $('#related-more').disabled = false;
  if (!append) $('#related-list').replaceChildren();
  const nodes = new Map(data.nodes.map(node => [node.id, node]));
  const fragment = document.createElement('div');
  fragment.innerHTML = data.edges.map(edge => {
    const outgoing = edge.source === selected.id, other = nodes.get(outgoing ? edge.target : edge.source);
    if (!other) return '';
    const assertion = edge.meta.class === 'assertion';
    return `<article class="relation-card"><div class="relation-title">${esc(human(edge.relation))}${!outgoing ? ' · incoming' : ''}${assertion ? ' · explicit source statement' : ''}</div><button class="node-link" data-node="${esc(other.id)}">${esc(other.label)}</button>${edge.meta.quote ? `<p class="quote">“${SourceReader.inline(edge.meta.quote)}”</p>` : other.excerpt ? `<p class="quote">${SourceReader.inline(other.excerpt.slice(0, 180))}…</p>` : ''}${edge.relation === 'mentions' ? '<span class="secondary">Textual alias match · inspect context</span>' : ''}${edge.evidence.filter(id => id !== other.id && id !== selected.id).slice(0, 3).map(id => `<button class="evidence-button" data-node="${esc(id)}">Read supporting source</button>`).join('')}</article>`;
  }).join('');
  bindNodeLinks(fragment);
  $('#related-list').append(...fragment.childNodes);
  state.relatedOffset += data.edges.length;
  $('#related-more').classList.toggle('hidden', state.relatedOffset >= data.total);
  $('#related-more').textContent = `Load more (${number(state.relatedOffset)} of ${number(data.total)})`;
  if (!data.total) $('#related-list').innerHTML = '<p class="empty">No connections of this type.</p>';
}

// Small, dependency-free force layout. The complete graph remains in SQLite;
// each drawing is a bounded, navigable neighborhood to keep labels readable.
let graphNodes = [], graphEdges = [], exploration = new GraphModel(), projectedGroups = new Map(), openGroups = new Set(), hoveredNode = null, branchFocus = null, box = { x: -500, y: -400, w: 1000, h: 800 };
const graphHistory = new GraphHistory();
const svg = $('#graph');

function graphCheckpoint(overrides = {}) {
  return {
    graph: exploration.checkpoint(), positions: graphNodes.map(node => ({ id: node.id, x: node.x, y: node.y, radius: node.radius })),
    box: { ...box }, branchFocus, openGroups: [...openGroups], grouped: $('#group-sources').checked,
    mode: state.currentGraphMode || $('#graph-mode').value, selected: state.selected, readerGroup: state.readerGroup || null,
    inspectorOpen: !$('.workspace').classList.contains('no-inspector'), inspectorScroll: $('#inspector').scrollTop,
    inspectorPanel: state.inspectorPanel || 'details', graphQueryText: state.graphQueryText || '',
    ...overrides
  };
}

function rememberGraph(action, overrides = {}) {
  if (state.restoringHistory || !graphNodes.length) return;
  graphHistory.record(graphCheckpoint(overrides), action);
  updateHistoryControls();
}

function updateHistoryControls() {
  const busy = !!state.restoringHistory || !!state.expansionsInFlight || !!state.graphLoading;
  $('#graph-back').disabled = busy || !graphHistory.canBack;
  $('#graph-forward').disabled = busy || !graphHistory.canForward;
  $('#graph-back').title = graphHistory.canBack ? 'Undo: ' + graphHistory.past.at(-1).action : 'No earlier graph view';
  $('#graph-forward').title = graphHistory.canForward ? 'Redo: ' + graphHistory.future.at(-1).action : 'No forward view';
  $('#graph-history-status').textContent = graphHistory.canBack ? `${graphHistory.past.length} previous view${graphHistory.past.length === 1 ? '' : 's'}` : 'No previous view';
}

function restoreGraph(snapshot) {
  state.restoringHistory = true;
  state.detailRequest++; state.relatedRequest = (state.relatedRequest || 0) + 1;
  exploration = new GraphModel(); exploration.restore(snapshot.graph);
  openGroups = new Set(snapshot.openGroups); branchFocus = snapshot.branchFocus; hoveredNode = null;
  state.selected = snapshot.selected; state.readerGroup = snapshot.readerGroup;
  state.graphQueryText = snapshot.graphQueryText || '';
  state.currentGraphMode = snapshot.mode; $('#graph-mode').value = snapshot.mode;
  $('#group-sources').checked = snapshot.grouped;
  $('.workspace').classList.toggle('no-inspector', !snapshot.inspectorOpen);
  drawGraph(exploration.snapshot(), false, snapshot.positions, snapshot.box);
  if (snapshot.selected) run(selectNode(snapshot.selected.id, snapshot.selected));
  else $('#detail').innerHTML = '<p class="secondary">Select a node to inspect its supporting sources.</p>';
  setInspectorPanel(snapshot.inspectorPanel || 'details', false);
  $('.workspace').classList.toggle('no-inspector', !snapshot.inspectorOpen);
  updateHistoryControls();
  // Allow the restored panel width to settle before restoring the exact pan/zoom.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    box = { ...snapshot.box }; applyBox();
    $('#inspector').scrollTop = snapshot.inspectorScroll;
    state.restoringHistory = false; updateHistoryControls();
  }));
}

function navigateGraph(direction) {
  if (state.expansionsInFlight || state.restoringHistory || state.graphLoading) return;
  const snapshot = direction === 'back' ? graphHistory.back(graphCheckpoint()) : graphHistory.forward(graphCheckpoint());
  if (snapshot) restoreGraph(snapshot);
}
function svgElement(name, attributes = {}) { const el = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value); return el; }
function applyBox() {
  svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
  const scale = Math.max(box.w / (svg.clientWidth || 700), box.h / (svg.clientHeight || 500));
  $$('.graph-node').forEach(group => {
    const node = graphNodes.find(n => n.id === group.dataset.id);
    if (!node) return;
    const main = node.id === (state.graphFocus || 'maladevi');
    const minimum = main ? 14 : node.kind === 'source_group' ? 13 : node.kind === 'passage' ? 2.5 : 5;
    const r = Math.max(minimum * scale, Math.min((main ? 19 : node.kind === 'source_group' ? 20 : node.kind === 'passage' ? 5 : 10) * scale, node.radius));
    $('circle', group).setAttribute('r', r);
    $('.hit-target', group).setAttribute('r', Math.max(r, 14 * scale));
    $('.node-label', group).style.fontSize = (main ? 15 : 13) * scale + 'px';
    $('.node-label', group).setAttribute('y', r + 19 * scale);
    if ($('.group-count', group)) { $('.group-count', group).style.fontSize = 12 * scale + 'px'; $('.group-count', group).setAttribute('y', 4 * scale); $('.group-count', group).style.display = r / scale < 12 ? 'none' : ''; }
  });
  $$('.graph-edge text').forEach(text => { text.style.fontSize = 11 * scale + 'px'; });
  updateGraphLabels();
}
function zoom(factor) { const w = box.w * factor, h = box.h * factor; if (w < 150 || w > 12000) return; box = { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }; applyBox(); }
function fitGraph() {
  if (!graphNodes.length) return;
  const minX = Math.min(...graphNodes.map(n => n.x)) - 125, maxX = Math.max(...graphNodes.map(n => n.x)) + 125;
  const minY = Math.min(...graphNodes.map(n => n.y)) - 80, maxY = Math.max(...graphNodes.map(n => n.y)) + 80;
  const ratio = (svg.clientWidth || 700) / (svg.clientHeight || 500);
  let w = maxX - minX, h = maxY - minY;
  if (w / h > ratio) h = w / ratio; else w = h * ratio;
  box = { x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h }; applyBox();
}
function highlightSelected() {
  $$('.graph-node').forEach(el => el.classList.toggle('selected', state.selected?.id === el.dataset.id));
  updateGraphLabels();
}

function updateGraphLabels() {
  if (!graphNodes.length) return;
  const width = svg.clientWidth || 700, height = svg.clientHeight || 500;
  const bounds = svg.getBoundingClientRect();
  const focus = branchFocus?.id || hoveredNode || state.selected?.id || 'maladevi';
  const branch = GraphLayout.branch(graphNodes, graphEdges, branchFocus);
  const neighbors = new Set([focus]);
  for (const edge of graphEdges) { if (edge.source === focus) neighbors.add(edge.target); if (edge.target === focus) neighbors.add(edge.source); }
  const candidates = graphNodes.filter(node => (!branch || branch.has(node.id)) && (node.kind !== 'passage' || node.id === focus || node.id === hoveredNode || graphNodes.length < 25)).map(node => {
    const text = $('.node-label', $$('.graph-node').find(group => group.dataset.id === node.id));
    const rectangle = text.getBoundingClientRect();
    return { id: node.id, x: rectangle.left + rectangle.width / 2 - bounds.left, y: rectangle.top - bounds.top,
      width: rectangle.width + 14,
      priority: node.id === focus ? 1000 : node.id === 'maladevi' ? 900 : node.kind === 'source_group' ? 750 : neighbors.has(node.id) ? 700 : exploration.progress.has(node.id) ? 600 : 100 };
  });
  const visible = GraphLayout.labels(candidates, width, Math.max(80, height - 42));
  for (const group of $$('.graph-node')) {
    group.classList.toggle('label-hidden', !visible.has(group.dataset.id));
    group.classList.toggle('context-dimmed', !branch && !!hoveredNode && !neighbors.has(group.dataset.id));
    group.classList.toggle('branch-muted', !!branch && !branch.has(group.dataset.id));
    group.classList.toggle('branch-active', !!branch && branch.has(group.dataset.id));
  }
  for (const edge of $$('.graph-edge')) {
    edge.classList.toggle('context-dimmed', !branch && !!hoveredNode && edge.dataset.source !== focus && edge.dataset.target !== focus);
    edge.classList.toggle('branch-muted', !!branch && !(branch.has(edge.dataset.source) && branch.has(edge.dataset.target)));
    edge.classList.toggle('branch-active', !!branch && branch.has(edge.dataset.source) && branch.has(edge.dataset.target));
  }
  $('#branch-focus').classList.toggle('hidden', !branchFocus);
  if (branchFocus) $('#branch-focus-label').textContent = 'Focused on ' + (exploration.nodes.get(branchFocus.id)?.label || 'selected branch') + (branchFocus.members ? ` · ${branchFocus.members.length} sources` : '');
}

function focusSelected() {
  const id = branchFocus?.id || state.selected?.id;
  if (!id) return;
  if (!branchFocus) branchFocus = { id };
  const neighborhood = GraphLayout.branch(graphNodes, graphEdges, branchFocus);
  const nodes = graphNodes.filter(node => neighborhood.has(node.id));
  if (!nodes.length) return;
  const minX = Math.min(...nodes.map(node => node.x)) - 160, maxX = Math.max(...nodes.map(node => node.x)) + 160;
  const minY = Math.min(...nodes.map(node => node.y)) - 90, maxY = Math.max(...nodes.map(node => node.y)) + 90;
  const ratio = (svg.clientWidth || 700) / (svg.clientHeight || 500);
  let w = maxX - minX, h = maxY - minY;
  if (w / h > ratio) h = w / ratio; else w = h * ratio;
  box = { x: (minX + maxX - w) / 2, y: (minY + maxY - h) / 2, w, h }; applyBox();
}

function drawGraph(data, preserve = false, restoredPositions = null, restoredBox = null) {
  hoveredNode = null;
  const projected = GraphLayout.project(data, new Set(exploration.progress.keys()), openGroups, $('#group-sources').checked);
  projectedGroups = projected.groups;
  data = projected;
  const center = data.focus || 'maladevi';
  const previous = new Map(preserve ? graphNodes.map(node => [node.id, node]) : []);
  if (restoredPositions) {
    const positions = new Map(restoredPositions.map(node => [node.id, node]));
    graphNodes = data.nodes.map(node => ({ ...node, ...positions.get(node.id) }));
  } else graphNodes = GraphLayout.layout(data.nodes, data.edges, previous, center);
  const map = new Map(graphNodes.map(n => [n.id, n]));
  graphEdges = data.edges.map(edge => ({ ...edge, a: map.get(edge.source), b: map.get(edge.target) })).filter(edge => edge.a && edge.b);
  $('#graph-edges').replaceChildren(); $('#graph-nodes').replaceChildren();
  for (const edge of graphEdges) {
    const group = svgElement('g', { class: 'graph-edge' + (edge.relation === 'mentions' || edge.relation === 'has_passage' ? ' mention' : ''), 'data-source': edge.source, 'data-target': edge.target });
    const mx = (edge.a.x + edge.b.x) / 2 + (edge.b.y - edge.a.y) * .045, my = (edge.a.y + edge.b.y) / 2 - (edge.b.x - edge.a.x) * .045;
    group.append(svgElement('path', { d: `M ${edge.a.x} ${edge.a.y} Q ${mx} ${my} ${edge.b.x} ${edge.b.y}`, fill: 'none', 'marker-end': edge.meta.class === 'assertion' ? 'url(#arrow)' : '', 'vector-effect': 'non-scaling-stroke' }));
    const title = svgElement('title'); title.textContent = `${edge.a.label} — ${human(edge.relation)} — ${edge.b.label}`; group.append(title);
    if (!edge.grouped && edge.meta.class === 'assertion' && edge.evidence.length) {
      group.style.cursor = 'pointer';
      group.addEventListener('click', () => { if (!panMoved) run(selectNode(edge.evidence[0])); });
    }
    if (graphNodes.length <= 12) {
      const label = svgElement('text', { x: (edge.a.x + edge.b.x) / 2, y: (edge.a.y + edge.b.y) / 2 - 7, 'text-anchor': 'middle' });
      label.textContent = human(edge.relation).slice(0, 28); group.append(label);
    }
    $('#graph-edges').append(group);
  }
  for (const node of graphNodes) {
    const main = node.id === center, r = main ? 24 : node.kind === 'source_group' ? 25 : node.kind === 'passage' ? 7 : 12;
    const expanded = exploration.progress.has(node.id);
    const group = svgElement('g', { class: 'graph-node' + (expanded ? ' expanded' : '') + (node.kind === 'source_group' ? ' source-group' : ''), transform: `translate(${node.x},${node.y})`, tabindex: 0, role: 'button', 'aria-label': (node.count ? node.count + ' ' : '') + node.label + '. Click to expand.', 'aria-expanded': String(expanded), 'data-id': node.id });
    group.append(svgElement('circle', { r, fill: colors[node.kind] || '#839a85' }));
    group.append(svgElement('circle', { r: 14, fill: 'transparent', stroke: 'none', class: 'hit-target' }));
    const label = svgElement('text', { y: r + 19, class: 'node-label' + (main ? ' center-label' : '') });
    const labelLength = node.kind === 'passage' ? 22 : 28;
    label.textContent = node.kind === 'source_group' ? node.count + ' ' + node.label.toLowerCase() : node.label.length > labelLength ? node.label.slice(0, labelLength - 2) + '…' : node.label; group.append(label);
    if (node.kind === 'source_group') { const count = svgElement('text', { class: 'group-count', y: 4 }); count.textContent = node.count; group.append(count); }
    const title = svgElement('title'); title.textContent = `${node.label} (${kinds[node.kind]}) · Click to expand connections`; group.append(title);
    const activate = () => node.kind === 'source_group' ? revealGroup(node.id) : activateGraphNode(node.id);
    group.addEventListener('click', () => { if (!panMoved) activate(); });
    group.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } });
    group.addEventListener('pointerenter', () => { hoveredNode = node.id; updateGraphLabels(); });
    group.addEventListener('pointerleave', () => { hoveredNode = null; updateGraphLabels(); });
    group.addEventListener('focus', () => { hoveredNode = node.id; updateGraphLabels(); });
    group.addEventListener('blur', () => { hoveredNode = null; updateGraphLabels(); });
    $('#graph-nodes').append(group);
  }
  $('#graph-count').textContent = `${graphNodes.length} visible · ${data.loaded} loaded`;
  $('#graph-limit').textContent = state.graphQueryText ? 'Question graph · ' + state.graphQueryText : exploration.progress.size ? 'Click another node to keep expanding. Reset graph starts again.' : 'Click a node to expand its connections. Factual edges open source evidence.';
  $('#overview').classList.toggle('hidden', !exploration.progress.size && !state.graphQueryText);
  updateExpansionButton();
  highlightSelected();
  if (restoredBox) { box = { ...restoredBox }; applyBox(); }
  else if (branchFocus) focusSelected(); else fitGraph();
  updateHistoryControls();
}

function revealGroup(id) {
  const group = projectedGroups.get(id);
  if (!group) return;
  rememberGraph('Open ' + group.count + ' ' + group.label.toLowerCase());
  openGroups.add(id);
  branchFocus = { id: group.expandedFrom, members: group.members.map(member => member.id) };
  state.readerGroup = group.members.map(member => member.id);
  drawGraph(exploration.snapshot(), true);
  run(selectNode(group.members[0].id));
  toast(`${group.count} ${group.label.toLowerCase()} revealed. Hover a source to see its label; click to read it.`);
}

function activateGraphNode(id) {
  run(expandNode(id));
}

function updateExpansionButton() {
  const id = state.selected?.id, progress = id ? exploration.progress.get(id) : null;
  const button = $('#expand-more');
  button.classList.toggle('hidden', !id || !exploration.nodes.has(id));
  button.disabled = !!progress?.busy || !!(progress && progress.total !== null && progress.offset >= progress.total);
  button.textContent = progress?.busy ? 'Expanding…' : button.disabled ? 'All connections shown' : progress ? 'Expand more' : 'Expand selected';
}

async function expandNode(id) {
  if (state.expansionsInFlight) return;
  rememberGraph('Expand ' + (exploration.nodes.get(id)?.label || state.selected?.label || 'node'));
  state.expansionsInFlight = (state.expansionsInFlight || 0) + 1;
  updateHistoryControls();
  branchFocus = { id };
  updateGraphLabels();
  const model = exploration;
  const inspection = selectNode(id);
  inspection.catch(() => {});
  try {
  if (!model.nodes.has(id)) {
    if (model.nodes.size >= model.maxNodes) { toast('The graph has reached 250 nodes. Reset the graph to start a new exploration.'); return; }
    const node = state.selected?.id === id ? state.selected : await api('node', { id });
    if (model !== exploration) return;
    model.nodes.set(id, { ...node, expandedFrom: 'maladevi' });
  }
  const operation = model.expand(id, (node, offset, limit) => api('related', { id: node, offset, limit }));
  updateExpansionButton();
  try {
    const result = await operation;
    if (model !== exploration || result.busy) return;
    drawGraph(model.snapshot(), true);
    const label = model.nodes.get(id).label;
    if (result.limited) toast('The graph has reached 250 nodes. Reset the graph to start a new exploration.');
    else if (!result.added && result.complete) toast('All connections for this node are already visible.');
    else toast(`Expanded ${label}: ${result.added} new nodes${result.complete ? ' · all connections loaded' : ''}.`);
  } finally { updateExpansionButton(); }
  await inspection;
  } finally {
    state.expansionsInFlight--;
    updateHistoryControls();
  }
}

async function loadGraph() {
  const request = ++state.graphRequest;
  state.graphLoading = true; updateHistoryControls();
  $('#graph-loading').classList.remove('hidden');
  try {
    const data = await api('graph', { focus: state.graphFocus, mode: $('#graph-mode').value, limit: state.graphFocus ? 65 : 95 });
    if (request === state.graphRequest) { exploration = new GraphModel(); exploration.reset(data); openGroups = new Set(); hoveredNode = null; branchFocus = null; state.readerGroup = null; state.graphQueryText = ''; state.currentGraphMode = $('#graph-mode').value; drawGraph(data); }
  } finally { if (request === state.graphRequest) { $('#graph-loading').classList.add('hidden'); state.graphLoading = false; updateHistoryControls(); } }
}
let pan = null, panMoved = false;
svg.addEventListener('pointerdown', event => { if (event.button !== 0) return; pan = { x: event.clientX, y: event.clientY, box: { ...box }, pointer: event.pointerId }; panMoved = false; });
svg.addEventListener('pointermove', event => {
  if (!pan) return;
  const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) { panMoved = true; svg.setPointerCapture(event.pointerId); }
  box.x = pan.box.x - dx * pan.box.w / svg.clientWidth; box.y = pan.box.y - dy * pan.box.h / svg.clientHeight; applyBox();
});
function stopPan() { if (pan && svg.hasPointerCapture(pan.pointer)) svg.releasePointerCapture(pan.pointer); pan = null; }
svg.addEventListener('pointerup', stopPan); svg.addEventListener('pointercancel', stopPan);
svg.addEventListener('wheel', event => { event.preventDefault(); zoom(event.deltaY > 0 ? 1.12 : .89); }, { passive: false });
svg.addEventListener('keydown', event => { if (event.target !== svg) return; if (event.key === '+') zoom(.8); if (event.key === '-') zoom(1.25); });

async function init() {
  state.summary = await api('summary');
  $('#total-nodes').textContent = number(state.summary.nodes);
  $('#doc-count').textContent = state.summary.by_kind.document + state.summary.by_kind.transcript;
  for (const [kind, label] of Object.entries(kinds)) { if (!state.summary.by_kind[kind]) continue; const option = document.createElement('option'); option.value = kind; option.textContent = `${label} (${number(state.summary.by_kind[kind])})`; $('#kind-filter').append(option); }
  $$('.nav-item[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  $('#open-chat').addEventListener('click', () => { setView('graph'); setInspectorPanel('chat'); });
  $('#panel-chat').addEventListener('click', () => setInspectorPanel('chat'));
  $('#panel-details').addEventListener('click', () => setInspectorPanel('details'));
  $('#chat-form').addEventListener('submit', event => run(sendChat(event)));
  $('#chat-input').addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); run(sendChat()); } });
  $$('[data-chat-question]').forEach(button => button.addEventListener('click', () => { $('#chat-input').value = button.dataset.chatQuestion; $('#chat-input').focus(); }));
  $('#chat-settings').addEventListener('click', () => run(openChatSettings()));
  $('#chat-settings-form').addEventListener('submit', event => run(saveChatSettings(event)));
  $('#close-chat-settings').addEventListener('click', () => { $('#chat-key').value = ''; $('#chat-settings-dialog').close(); });
  $('#chat-settings-dialog').addEventListener('close', () => { $('#chat-key').value = ''; });
  $('#chat-provider').addEventListener('change', () => { $('#chat-model').value = ''; showChatProvider(); });
  // Remembered per browser; the graph follows each question unless turned off.
  try { $('#chat-auto-graph').checked = localStorage.getItem('maladevi-chat-auto-graph') !== 'off'; } catch {}
  $('#chat-auto-graph').addEventListener('change', () => { try { localStorage.setItem('maladevi-chat-auto-graph', $('#chat-auto-graph').checked ? 'on' : 'off'); } catch {} });
  $('#clear-chat').addEventListener('click', () => { if (state.chatBusy) return; state.chatTurns = []; state.chatResults.clear(); $('#chat-messages').innerHTML = '<p class="chat-empty">Start a new question or source search.</p>'; });
  $('#search').addEventListener('input', () => { clearTimeout(state.searchTimer); state.searchTimer = setTimeout(() => run(doSearch()), 250); });
  $('#kind-filter').addEventListener('change', () => run(doSearch()));
  $('#more-search').addEventListener('click', () => run(doSearch(true)));
  for (const name of ['library', 'media']) { $('#' + name + '-kind').addEventListener('change', () => run(loadList(name, false))); $('#' + name + '-more').addEventListener('click', () => run(loadList(name, true))); }
  $('#close-inspector').addEventListener('click', () => $('.workspace').classList.add('no-inspector'));
  $('#graph-mode').addEventListener('change', () => { rememberGraph('Change graph view'); state.graphFocus = ''; run(loadGraph()); });
  $('#overview').addEventListener('click', () => { rememberGraph('Reset graph'); state.graphFocus = ''; run(loadGraph()); });
  $('#graph-back').addEventListener('click', () => navigateGraph('back'));
  $('#graph-forward').addEventListener('click', () => navigateGraph('forward'));
  $('#expand-more').addEventListener('click', () => { if (state.selected) run(expandNode(state.selected.id)); });
  $('#fit').addEventListener('click', fitGraph); $('#zoom-in').addEventListener('click', () => zoom(.8)); $('#zoom-out').addEventListener('click', () => zoom(1.25));
  $('#group-sources').addEventListener('change', () => { rememberGraph('Change source grouping', { grouped: !$('#group-sources').checked }); drawGraph(exploration.snapshot(), true); });
  $('#collapse-sources').addEventListener('click', () => { rememberGraph('Collapse source groups'); openGroups.clear(); $('#group-sources').checked = true; drawGraph(exploration.snapshot(), true); });
  $('#focus-selected').addEventListener('click', () => { rememberGraph('Focus selected node'); branchFocus = null; focusSelected(); });
  $('#clear-focus').addEventListener('click', () => { rememberGraph('Show all branches'); branchFocus = null; hoveredNode = null; updateGraphLabels(); fitGraph(); });
  new ResizeObserver(() => { if (state.view === 'graph' && !state.restoringHistory) { if (branchFocus) focusSelected(); else fitGraph(); } }).observe(svg);
  if (window.innerWidth < 1200) $('.workspace').classList.add('no-inspector');
  await loadGraph();
  await initializeChat();
  if (window.innerWidth >= 1200) await selectNode('maladevi');
}
$('#reconnect').addEventListener('click', () => run(api('health').then(() => {
  $('#connection-status').classList.add('hidden');
  toast('Local connection restored. Your current graph is preserved.');
})));
run(prepareOfflineApp());
run(init());
