const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BrowserArchive = require('../static/archive-client.js');
const ArchiveRetrieval = require('../static/archive-retrieval.js');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/graph.json'), 'utf8'));
const archive = new BrowserArchive(data);
const retrieval = new ArchiveRetrieval(archive);

test('natural-language archive search returns source-backed conservation passages', () => {
  const result = retrieval.retrieve('What conservation work is documented?');
  assert.ok(result.evidence.length > 0);
  assert.ok(result.evidence.some(item => /conservation|restoration|dismantling/i.test(item.text)));
  for (const source of result.evidence) {
    const original = archive.nodes.get(source.id);
    assert.ok(original);
    assert.equal(source.text, original.text);
    assert.equal(source.meta.path, original.meta.path);
  }
});

test('Hindi questions, named entities, and contextual follow-ups retrieve evidence', () => {
  const hindi = retrieval.retrieve('मंदिर के संरक्षण के बारे में बताओ');
  assert.ok(hindi.evidence.length > 0);
  const named = retrieval.retrieve('What does Krishna Deva say about the architecture?');
  assert.ok(named.entityIds.includes('krishna-deva'));
  const followup = retrieval.retrieve('Tell me more about it', { contextEntities: named.entityIds });
  assert.ok(followup.evidence.length > 0);
  assert.ok(followup.entityIds.includes('krishna-deva'));
});

test('photo and video requests prefer actual media catalog records', () => {
  assert.equal(retrieval.retrieve('Find photographs of sculptures').evidence[0].kind, 'photo');
  assert.equal(retrieval.retrieve('Find videos of Maladevi').evidence[0].kind, 'video');
});

test('short topic follow-ups retain the earlier question without needing a named entity', () => {
  const first = retrieval.retrieve('What conservation work is documented?');
  const next = retrieval.retrieve('Tell me more', { contextQuestion: first.contextQuestion });
  assert.ok(next.evidence.length > 0);
  assert.ok(next.evidence.some(item => /conservation/i.test(item.text)));
  assert.match(next.contextQuestion, /conservation/);
});

test('question graph uses only existing archive nodes and relationships', () => {
  const result = retrieval.retrieve('What does Krishna Deva say about the architecture?');
  const graph = retrieval.graph(result);
  const sourceEdges = new Map(data.edges.map(edge => [edge.id, edge]));
  const ids = new Set(graph.nodes.map(node => node.id));
  assert.ok(graph.nodes.length > 0 && graph.nodes.length <= 65);
  for (const node of graph.nodes) assert.ok(archive.nodes.has(node.id));
  for (const edge of graph.edges) {
    assert.deepEqual(edge, sourceEdges.get(edge.id));
    assert.ok(ids.has(edge.source) && ids.has(edge.target));
  }
  for (const evidence of result.evidence) assert.ok(ids.has(evidence.id));
});

test('unrelated questions return no evidence and cannot invent a question graph', () => {
  const result = retrieval.retrieve('ZyxqnovelplanetaryX747');
  assert.equal(result.evidence.length, 0);
  assert.equal(retrieval.graph(result).nodes.length, 0);
});

test('chat media follows the question: murti finds sculpture photos and timestamped transcript moments', () => {
  for (const question of ['can you tell more about the murti', 'मूर्ति के बारे में बताओ']) {
    const { media } = retrieval.retrieve(question);
    assert.ok(media.photos.length >= 6, question);
    assert.ok(media.photos.slice(0, 6).every(photo => photo.kind === 'photo' && photo.meta.folder.startsWith('03_Sculptures')), question);
    assert.ok(media.videos.length > 0 && media.videos.every(video => video.kind === 'video' && archive.nodes.get(video.id)));
    const moment = media.videos.find(video => video.moment)?.moment;
    assert.ok(moment, question);
    assert.match(moment.timestamp, /^\d{1,2}(:\d{2}){1,2}$/);
    assert.ok(Number.isFinite(moment.seconds));
    assert.match(moment.excerpt, /मूर्ति|प्रतिमा|murti|sculpture/i);
    assert.doesNotMatch(moment.excerpt, /\[\d|Title:/);
    assert.equal(archive.nodes.get(moment.id).kind, 'passage');
  }
});

test('chat media stays specific to the question', () => {
  assert.deepEqual(retrieval.retrieve('xyzzy qwerty').media, { photos: [], photoCount: 0, videos: [], videoCount: 0 });
  const shikhara = retrieval.retrieve('What about the shikhara?');
  assert.ok(shikhara.media.photos.length > 0);
  assert.ok(shikhara.media.photos.every(photo => /shikhara|sikhara|शिखर/i.test(photo.text + photo.meta.folder)));
  const all = retrieval.retrieve('show me photos').media;
  assert.ok(all.photos.length > 0 && all.videos.length === 0);
  // A topic, or the previous question's topic in a follow-up, narrows the photos.
  assert.ok(retrieval.retrieve('photos of the shikhara').media.photoCount < all.photoCount);
  const followUp = retrieval.retrieve('show me photos of it', { contextQuestion: shikhara.contextQuestion, contextEntities: shikhara.entityIds }).media;
  assert.ok(followUp.photoCount > 0 && followUp.photoCount < all.photoCount);
  const ids = followUp.photos.map(photo => photo.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('misspelled words are matched to archive words, and the app vocabulary is never "corrected"', () => {
  const typo = retrieval.retrieve('what are the refrence fcareved in maladevi temple');
  assert.deepEqual(typo.corrections, [{ from: 'refrence', to: 'reference' }, { from: 'fcareved', to: 'carved' }]);
  assert.ok(typo.evidence.length > 0 && typo.media.photos.length > 0);
  const variant = retrieval.retrieve('tell me about the shikara');
  assert.deepEqual(variant.corrections, [{ from: 'shikara', to: 'shikhara' }]);
  assert.ok(variant.media.photos.length > 0);
  for (const question of ['can you tell more about the murti', 'What conservation work is documented?', 'मूर्ति के बारे में बताओ', 'ZyxqnovelplanetaryX747']) {
    assert.deepEqual(retrieval.retrieve(question).corrections, [], question);
  }
});

test('the question graph includes the photos and videos shown in chat', () => {
  const result = retrieval.retrieve('can you tell more about the murti');
  const graph = retrieval.graph(result);
  const ids = new Set(graph.nodes.map(node => node.id));
  assert.ok(result.media.photos.slice(0, 6).every(photo => ids.has(photo.id)));
  assert.ok(result.media.videos.every(video => ids.has(video.id)));
  assert.ok(graph.nodes.length <= 65);
  for (const edge of graph.edges) assert.ok(ids.has(edge.source) && ids.has(edge.target));
});

test('short real words are not "corrected", Hinglish finds topics, and media-only follow-ups keep the topic', () => {
  for (const question of ['video where someone talks about the murti', 'khajuraho ticket price', 'mandir kab bana tha', 'garbh grih me kya hai']) {
    assert.deepEqual(retrieval.retrieve(question).corrections, [], question);
  }
  assert.ok(retrieval.retrieve('garbh grih me kya hai').entityIds.includes('garbhagriha'));
  assert.ok(retrieval.retrieve('shilalekh kya likha hai').entityIds.includes('inscriptions'));
  assert.ok(retrieval.retrieve('mala devi mandir ka itihas batao').evidence.length > 0);
  assert.ok(retrieval.retrieve('maladevi ki photos dikhao').media.photos.length > 0);
  const first = retrieval.retrieve('Tell me about the shikhara');
  const videos = retrieval.retrieve('what about videos?', { contextQuestion: first.contextQuestion, contextEntities: first.entityIds });
  assert.ok(videos.entityIds.includes('shikhara'));
  assert.ok(videos.media.videoCount < retrieval.retrieve('show me videos').media.videoCount);
  const restored = retrieval.retrieve('when was it restored?', { contextQuestion: videos.contextQuestion, contextEntities: videos.entityIds });
  assert.ok(restored.entityIds.includes('shikhara') && restored.evidence.length > 0);
});

test('the no-AI summary quotes the matching sources with correct numbers and suggests topics', () => {
  const squash = text => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  for (const question of ['When was the temple built?', 'what are the refrence fcareved in maladevi temple', 'who was alexander cunningam']) {
    const result = retrieval.retrieve(question);
    const { points, topics } = retrieval.summarize(result);
    assert.ok(points.length >= 3, question);
    for (const point of points) {
      const source = result.evidence[point.number - 1];
      assert.equal(point.id, source.id);
      assert.ok(squash(source.text).includes(squash(point.text.replace(/…/g, '')).slice(0, 20)), `${question}: ${point.text}`);
      assert.doesNotMatch(point.text, /https?:|\]\(|\*\*|\|/);
    }
    assert.ok(topics.length > 0 && topics.every(topic => topic.id !== 'maladevi' && archive.nodes.get(topic.id)));
  }
  assert.ok(retrieval.summarize(retrieval.retrieve('who was alexander cunningam')).topics.some(topic => topic.id === 'cunningham'));
  assert.deepEqual(retrieval.summarize(retrieval.retrieve('xyzzy qwerty')), { points: [], topics: [] });
});

test('"written on the pillar" means inscriptions in English, Hinglish, and Hindi, but authorship does not', () => {
  for (const question of ['give me the information written on the pillar.', 'stambh par kya likha hai', 'स्तंभ पर क्या लिखा है', 'what is engraved on the columns?']) {
    const result = retrieval.retrieve(question, { limit: 10 });
    assert.ok(result.entityIds.includes('inscriptions'), question);
    assert.ok(result.evidence.filter(item => /inscri|epigraph/i.test(item.label + item.text)).length >= 6, question);
    assert.ok(!result.evidence.slice(0, 3).some(item => /Lecture 9/.test(item.label)), question);
  }
  const author = retrieval.retrieve('What has Krishna Deva written about the temple?');
  assert.ok(author.entityIds.includes('krishna-deva') && !author.entityIds.includes('inscriptions'));
  assert.equal(retrieval.retrieve('give me information about the jali').highlights.some(([term]) => term === 'information'), false);
});
