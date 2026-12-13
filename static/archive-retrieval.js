/* Retrieval and graph selection only. This module does not generate AI answers. */
(function (root) {
  'use strict';
  const sourceKinds = new Set(['passage', 'statement', 'event', 'reference', 'photo', 'video']);
  const entityKinds = new Set(['monument', 'place', 'person', 'architecture', 'organization', 'deity', 'tradition', 'dynasty', 'topic']);
  const stop = new Set(('a an the and or is are was were be been being of in on at to for from with by about tell me please what when where who why how does do did can could would should it its this that there their they them more also have has had which show find search give explain know knowledge temple maladevi mala devi मुझे के की का को में पर से और क्या कब कहाँ कौन क्यों कैसे है हैं था थे यह उस बारे बताओ बताइए मंदिर माला देवी ' +
    // Hindi written in English letters (Hinglish) question and filler words.
    'ka ki ke ko mein se par aur hai hain tha thi kya kab kahan kaun kaise kyun kyon batao bataiye bataye dikhao dikhaiye mujhe ye yeh wo woh iska uska iske uske kiski kiska kiske koi kuch bhi mandir likha raha rahe rahi gaya gayi ' +
    // Request fillers that match unrelated text ("information board", "has written").
    'information info details detail jankari जानकारी').split(/\s+/));
  const synonyms = [
    ['construction', 'built', 'building', 'builder', 'patronage', 'patron', 'निर्माण', 'बनाया'],
    ['conservation', 'restoration', 'reconstruction', 'dismantling', 'anastylosis', 'restored', 'restore', 'restoring', 'जीर्णोद्धार', 'संरक्षण', 'पुनर्निर्माण'],
    ['architecture', 'architectural', 'plan', 'engineering', 'structure', 'वास्तुकला', 'शैली'],
    ['history', 'historical', 'chronology', 'इतिहास'],
    ['inscription', 'inscriptions', 'epigraphy', 'epigraphic', 'शिलालेख', 'अभिलेख'],
    ['religion', 'religious', 'affiliation', 'dedication', 'jain', 'jainism', 'digambara', 'जैन', 'धर्म'],
    ['sculpture', 'sculptures', 'iconography', 'deity', 'deities', 'carving', 'carvings', 'carved', 'relief', 'reliefs', 'tirthankara', 'tirthankaras', 'yaksha', 'yakshas', 'yakshi', 'yakshis', 'goddess', 'मूर्ति', 'मूर्तियां'],
    ['date', 'dating', 'century', 'period', 'कब', 'kab', 'शताब्दी'],
    ['location', 'located', 'geographic', 'कहाँ', 'kahan', 'स्थान'],
  ];
  // Words that name the same thing across English, Hindi, and romanized Hindi. They count as exact matches.
  const equivalents = [
    ['murti', 'murtis', 'murtiyan', 'murtiyon', 'moorti', 'murthi', 'pratima', 'idol', 'idols', 'statue', 'statues', 'sculpture', 'sculptures', 'मूर्ति', 'मूर्तियां', 'मूर्तियाँ', 'मूर्तियों', 'प्रतिमा', 'प्रतिमाएं', 'प्रतिमाओं'],
    ['history', 'itihas', 'itihaas', 'इतिहास'],
    ['inscription', 'inscriptions', 'shilalekh', 'abhilekh', 'शिलालेख', 'अभिलेख'],
    ['pillar', 'pillars', 'column', 'columns', 'stambha', 'stambh', 'khamba', 'khambha', 'स्तंभ', 'स्तम्भ', 'खंभा', 'खम्भा', 'खंभे'],
    ['construction', 'nirman', 'bana', 'banaya', 'banwaya', 'banvaya', 'निर्माण', 'बनाया'],
    ['garbhagriha', 'garbhgriha', 'garbhagrih', 'garbhgrih', 'garbha', 'garbh', 'griha', 'grih', 'sanctum', 'गर्भगृह'],
  ];
  // Everyday phrasings that mean an archive concept: "what is written on the pillar" asks about inscriptions.
  // The cue words themselves drop to a weak weight so "Krishna Deva has written…" does not outrank inscriptions.
  const cues = [
    { // "Written on the pillar", "what is written", "engraved", "लिखा" — but not "what has Krishna Deva written".
      pattern: /\b(?:engrav\w*|inscribed|incised|lettering|script)\b|\b(?:written|writing|writings)\s+(?:on|upon|over|at)\b|\bwhat(?:'s|\s+is|\s+was|\s+are)\s+written\b|\blikh[aie]\b|लिख/u,
      words: ['written', 'writing', 'writings', 'engraved', 'engraving', 'engravings', 'inscribed', 'incised', 'script', 'lettering', 'likha', 'likhi', 'likhe', 'लिखा', 'लिखी', 'लिखे', 'लिखावट'],
      concept: ['inscription', 'inscriptions', 'inscribed', 'epigraphy', 'shilalekh', 'abhilekh', 'शिलालेख', 'अभिलेख'] },
  ];
  const mediaWords = new Set('photo photos photograph photographs image images picture pictures tasveer tasvir चित्र फोटो तस्वीर तस्वीरें video videos film films वीडियो transcript transcripts timestamp प्रतिलिपि'.split(' '));
  // "What about videos?", "and the jali?", and questions with no topic of their own continue the previous question.
  const followUpPattern = /\b(it|that|them|more|also|its)\b|^\s*(?:what|how)\s+about\b|^\s*(?:and|aur)\b|इसके|उसके|और बताओ/u;
  const normalize = value => String(value || '').normalize('NFC').toLocaleLowerCase();
  const tokens = value => normalize(value).match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const plain = value => String(value || '').replace(/[#*`>|]/g, ' ').replace(/\s+/g, ' ').trim();
  // Optimal string alignment distance (insertions, deletions, substitutions, swaps), stopping once it exceeds max.
  const editDistance = (a, b, max) => {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let before = null, previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i]; let smallest = i;
      for (let j = 1; j <= b.length; j++) {
        let value = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (before && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, before[j - 2] + 1);
        row.push(value); smallest = Math.min(smallest, value);
      }
      if (smallest > max) return max + 1;
      before = previous; previous = row;
    }
    return previous[b.length];
  };
  const stamp = /\[(\d{1,2}(?::\d{2}){1,2})\]/g;
  // Automatic captions repeat the end of the previous caption line; drop that overlap for display.
  const dedupeCaptions = text => {
    let previous = [];
    return text.split(/(\[\d{1,2}(?::\d{2}){1,2}\])/).map(part => {
      if (/^\[\d/.test(part)) return part;
      const words = part.split(/\s+/).filter(Boolean);
      let overlap = 0;
      for (let size = Math.min(previous.length, words.length); size >= 2 && !overlap; size--) if (previous.slice(-size).join(' ') === words.slice(0, size).join(' ')) overlap = size;
      previous = words;
      return ' ' + words.slice(overlap).join(' ') + ' ';
    }).join('');
  };
  // Markdown text -> readable sentences. Table rows give their most descriptive cell (usually the caption).
  const inline = value => String(value || '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ')
    .replace(/\[\d{1,2}(?::\d{2}){1,2}\]/g, ' ').replace(/[*_`#>]+/g, ' ').replace(/^\s*[-+]\s+/, '').replace(/\s+/g, ' ').trim();
  const sentences = text => {
    const units = [];
    for (const line of String(text || '').replace(/^Title:[\s\S]*?={8,}/, '').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || /^\|?[\s:|-]+$/.test(trimmed)) continue;
      if (trimmed.startsWith('|')) {
        const cells = trimmed.split('|').map(inline).filter(cell => /\p{L}{3,}\S*\s+\S*\p{L}{3,}/u.test(cell) && !/\.(jpe?g|png|webp)\b|\b\d+(\.\d+)?\s?(mb|kb)\b|^cc\b|^public domain/i.test(cell));
        if (cells.length) units.push(cells.sort((a, b) => b.length - a.length)[0]);
        continue;
      }
      // Abbreviations such as "Vol.", "p.", "c." (circa), and "Dr." do not end a sentence.
      const guarded = inline(trimmed).replace(/\b(Vol|vol|Vols|pp?|c|ca|Dr|Mr|Mrs|Ms|Sir|St|No|Nos|no|fig|Fig|ed|eds|cf|vs|approx|Ch|ch|Sec|Pt|Prof|Govt|Dept|Ltd|Jr|Sr)\.\s/g, '$1.');
      units.push(...guarded.split(/(?<=[.!?।])\s+(?=[\p{Lu}\p{Lo}"“(])/u).map(unit => unit.replace(//g, ' ')).filter(unit => unit.length > 3));
    }
    return units;
  };
  // Finds the first matching question word in a transcript passage: a short quotation and the caption timestamp before it.
  const locate = (text, terms, size = 210) => {
    const clean = plain(dedupeCaptions(String(text || '').replace(/^Title:[\s\S]*?={8,}/, '')));
    const lower = normalize(clean);
    let at = -1;
    if (lower.length === clean.length) for (const [term, weight] of terms) {
      if (weight < .6 || mediaWords.has(term)) continue;
      const index = lower.indexOf(term);
      if (index >= 0 && (at < 0 || index < at)) at = index;
    }
    let timestamp = null;
    if (at >= 0) for (const match of clean.slice(0, at).matchAll(stamp)) timestamp = match[1];
    let start = Math.max(0, at - 70);
    if (start && clean.indexOf(' ', start) >= 0 && clean.indexOf(' ', start) < at) start = clean.indexOf(' ', start) + 1;
    const shown = clean.slice(start, start + size).replace(stamp, ' ').replace(/^[\d:]*\]|\[[\d:]*$/g, '').replace(/\s+/g, ' ').trim();
    return { timestamp, seconds: timestamp && timestamp.split(':').reduce((total, part) => total * 60 + Number(part), 0),
      excerpt: (start ? '…' : '') + shown + (start + size < clean.length ? '…' : '') };
  };
  class ArchiveRetrieval {
    constructor(archive) {
      this.archive = archive; this.documents = []; this.frequencies = new Map();
      this.entities = archive.data.nodes.filter(node => entityKinds.has(node.kind));
      // Words the app itself understands are never treated as misspellings, even when no record uses them ("murti").
      this.dictionary = new Set([...equivalents.flat(), ...synonyms.flat(), ...mediaWords, ...this.entities.flatMap(node => (node.meta.aliases || [node.label]).flatMap(tokens))]);
      // Transcript document -> its catalogued video, for timestamped transcript matches.
      this.videoOfTranscript = new Map(archive.data.edges.filter(edge => edge.relation === 'has_transcript').map(edge => [edge.target, edge.source]));
      for (const node of archive.data.nodes) {
        if (!sourceKinds.has(node.kind)) continue;
        const kindWords = node.kind === 'photo' ? 'photo photos photograph photographs image images picture pictures चित्र फोटो' : node.kind === 'video' ? 'video videos film films वीडियो' : node.kind === 'passage' && node.meta.timestamp ? 'transcript transcripts timestamp प्रतिलिपि' : '';
        // Catalog folder and category names describe the media, e.g. "Sculptures Tirthankaras Yakshas and Deities".
        const catalog = node.kind === 'photo' || node.kind === 'video' ? [node.meta.folder, node.meta.category].filter(Boolean).join(' ').replace(/^\d+_/, '').replace(/_/g, ' ') : '';
        const body = [node.label, node.meta.heading || '', node.text, catalog, kindWords].join('\n');
        const list = tokens(body), counts = new Map();
        for (const term of list) counts.set(term, (counts.get(term) || 0) + 1);
        for (const term of counts.keys()) this.frequencies.set(term, (this.frequencies.get(term) || 0) + 1);
        this.documents.push({ node, body, counts, length: list.length });
      }
      this.averageLength = this.documents.reduce((sum, doc) => sum + doc.length, 0) / this.documents.length || 1;
    }
    // The closest archive word for a misspelled one, e.g. "refrence" -> "reference". Common words are left alone;
    // a word found in at most five records gets a one-letter variant that is at least twenty times more common ("shikara").
    correct(term) {
      const known = this.frequencies.get(term) || 0;
      // Short words are too often real words the archive simply does not use ("talks", "price", "bana").
      if (term.length < (known ? 5 : 6) || /\d/.test(term) || known > 5 || this.dictionary.has(term)) return null;
      const max = known || term.length < 8 ? 1 : 2;
      let best = null;
      for (const [word, count] of this.frequencies) {
        // Words found in at least three records, so the archive's own typos are not suggested.
        if (count < Math.max(3, known * 20) || stop.has(word) || word === term || Math.abs(word.length - term.length) > max) continue;
        const distance = editDistance(term, word, max);
        if (distance <= max && (!best || distance < best.distance || (distance === best.distance && count > best.count))) best = { word, distance, count };
      }
      return best?.word || null;
    }
    retrieve(question, options = {}) {
      const corrections = [], original = [];
      for (const term of tokens(question).filter(term => !stop.has(term))) {
        const fixed = this.correct(term);
        if (fixed) corrections.push({ from: term, to: fixed });
        if (!fixed || this.frequencies.has(term)) original.push(term);
        if (fixed) original.push(fixed);
      }
      // Corrected words also take part in entity, follow-up, and synonym matching.
      const query = normalize(question) + (corrections.length ? ' ' + corrections.map(item => item.to).join(' ') : '');
      const terms = new Map(original.map(term => [term, 1]));
      for (const group of equivalents) if (group.some(term => terms.get(term) === 1)) for (const word of group) if (!terms.has(word)) terms.set(word, .8);
      for (const cue of cues) if (cue.pattern.test(query)) {
        for (const word of cue.words) if (terms.get(word) === 1) terms.set(word, .35);
        for (const word of cue.concept) if (!(terms.get(word) >= .8)) terms.set(word, .8);
      }
      // Exact and equivalent words (e.g. "garbh grih" -> garbhagriha) also find entities by their aliases.
      const entityQuery = query + ' ' + [...terms].filter(([, weight]) => weight >= .8).map(([term]) => term).join(' ');
      const followUp = !original.some(term => !mediaWords.has(term)) || followUpPattern.test(query);
      if (followUp && options.contextQuestion) {
        for (const term of tokens(options.contextQuestion).filter(term => !stop.has(term))) if (!terms.has(term)) terms.set(term, .6);
      }
      const asked = tokens(query);
      for (const group of synonyms) if (group.some(term => asked.includes(term) || terms.get(term) >= .8)) for (const word of group) if (!terms.has(word)) terms.set(word, .35);
      const entities = this.entities.filter(node => (node.meta.aliases || [node.label]).some(alias => {
        const pattern = tokens(alias);
        return pattern.length && new RegExp('(?:^|[^\\p{L}\\p{M}\\p{N}])' + pattern.join('[^\\p{L}\\p{M}\\p{N}]+') + '(?:$|[^\\p{L}\\p{M}\\p{N}])', 'u').test(entityQuery);
      }));
      const context = followUp ? (options.contextEntities || []).filter(id => id !== 'maladevi') : [];
      const meaningfulEntities = new Set(entities.filter(node => node.id !== 'maladevi').map(node => node.id));
      for (const id of context) meaningfulEntities.add(id);
      if (!terms.size && !meaningfulEntities.size && entities.some(node => node.id === 'maladevi')) { terms.set('maladevi', 1); terms.set('overview', .5); }
      const preferredKind = /\b(photos?|photographs?|images?|pictures?|tasveer|tasvir)\b|फोटो|चित्र|तस्वीर/u.test(query) ? 'photo' : /\b(videos?|films?)\b|वीडियो/u.test(query) ? 'video' : '';
      // "Show me photos" has no topic of its own, so every record of the requested kind is a candidate.
      // Words that appear nowhere in the archive do not count as a topic.
      const hasTopic = meaningfulEntities.size > 0 || [...terms].some(([term, weight]) => weight >= .6 && !mediaWords.has(term) && this.frequencies.has(term));
      const scored = [], photoHits = [], videoHits = new Map();
      const addVideo = (id, score, passage) => {
        const hit = videoHits.get(id) || { id, catalogScore: 0, momentScore: 0, moment: null };
        if (!passage) hit.catalogScore = Math.max(hit.catalogScore, score);
        else if (score > hit.momentScore) { hit.momentScore = score; hit.moment = passage; }
        videoHits.set(id, hit);
      };
      for (const doc of this.documents) {
        let score = 0, exact = 0, topical = 0;
        for (const [term, weight] of terms) {
          const tf = doc.counts.get(term) || 0;
          if (!tf) continue;
          const df = this.frequencies.get(term) || 0;
          const idf = Math.log(1 + (this.documents.length - df + .5) / (df + .5));
          const part = weight * idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * doc.length / this.averageLength));
          score += part;
          if (weight >= .8) exact++;
          // Words such as "photo" match every photo record, so they never make media relevant by themselves.
          if (!mediaWords.has(term)) topical += part;
        }
        const links = this.archive.adjacency.get(doc.node.id) || [];
        const matches = links.filter(edge => edge.source === doc.node.id && edge.relation === 'mentions' && meaningfulEntities.has(edge.target));
        score += matches.length * 2;
        const kind = doc.node.kind;
        if (kind === 'photo' || kind === 'video' || doc.node.meta.timestamp) {
          const relevant = topical > 0 || matches.length > 0;
          const mediaScore = relevant ? topical + matches.length * 2 : preferredKind === kind && !hasTopic ? score : 0;
          if (mediaScore > 0 && kind === 'photo') photoHits.push({ node: doc.node, score: mediaScore });
          else if (mediaScore > 0 && kind === 'video') addVideo(doc.node.id, mediaScore, null);
          else if (relevant && this.videoOfTranscript.has(doc.node.meta.document)) addVideo(this.videoOfTranscript.get(doc.node.meta.document), mediaScore, doc.node);
        }
        if (!score || (!exact && !matches.length && original.length)) continue;
        if (doc.node.meta.path?.endsWith('.pdf') || doc.node.meta.path?.endsWith('.html')) score *= .68;
        if (doc.node.kind === 'photo' || doc.node.kind === 'video') score *= .65;
        if (doc.node.kind === 'statement') score *= 1.15;
        if (preferredKind) score *= doc.node.kind === preferredKind ? 4 : .55;
        scored.push({ node: doc.node, score, matches: matches.map(edge => edge.target), exact });
      }
      scored.sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id));
      const evidence = [], seen = new Set(), perSource = new Map();
      const limit = options.limit || 8;
      for (const result of scored) {
        const fingerprint = plain(result.node.text).toLocaleLowerCase();
        if (seen.has(fingerprint)) continue;
        const path = result.node.meta.path || result.node.id;
        if ((perSource.get(path) || 0) >= 3 && evidence.length < limit - 1) continue;
        seen.add(fingerprint); perSource.set(path, (perSource.get(path) || 0) + 1);
        evidence.push({ id: result.node.id, label: result.node.label, kind: result.node.kind, text: result.node.text, meta: result.node.meta, matchedEntities: result.matches });
        if (evidence.length >= limit) break;
      }
      const selectedEntities = new Set([...meaningfulEntities]);
      for (const item of evidence) for (const id of item.matchedEntities) selectedEntities.add(id);
      return { question, evidence, entityIds: [...selectedEntities], matchCount: scored.length, method: 'archive_text_retrieval', corrections, followUp,
        media: this.selectMedia(photoHits, videoHits, this.highlightTerms(terms, meaningfulEntities), options),
        highlights: [...this.highlightTerms(terms, meaningfulEntities)].filter(([term, weight]) => weight >= .6 && !mediaWords.has(term)),
        contextQuestion: (followUp && options.contextQuestion ? options.contextQuestion + '\n' + question : question).slice(-2500) };
    }
    // A summary without AI: for each matching source, its sentence (or table caption, or transcript line) that best
    // matches the question, numbered like the sources. Nothing is paraphrased or invented.
    // Options: limit (points, default 5) and perSource (best sentences taken from each source, kept in source order).
    summarize(result, options = {}) {
      const limit = options.limit || 5, perSource = options.perSource || 1, maxLength = perSource > 1 ? 560 : 320;
      const terms = new Map(result.highlights || []), points = [], seen = new Set();
      const score = text => { const lower = normalize(text); let total = 0; for (const [term, weight] of terms) if (lower.includes(term)) total += weight; return total; };
      result.evidence.forEach((item, index) => {
        if (points.length >= limit) return;
        const units = item.meta.timestamp ? [locate(item.text, terms, perSource > 1 ? 380 : 230).excerpt] : sentences(item.text);
        const ranked = units.map((unit, position) => ({ unit, position, value: score(unit) - (unit.length < 35 ? .5 : 0) }))
          .filter(entry => entry.value > 0).sort((a, b) => b.value - a.value || a.position - b.position);
        const chosen = [];
        for (const entry of ranked) {
          const key = normalize(entry.unit).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 90);
          if (seen.has(key)) continue;
          seen.add(key); chosen.push(entry);
          if (chosen.length >= perSource) break;
        }
        if (!chosen.length) return;
        const text = chosen.sort((a, b) => a.position - b.position).map(entry => entry.unit).join(' ');
        points.push({ text: text.length > maxLength ? text.slice(0, maxLength - 3).replace(/\s+\S*$/, '') + '…' : text, number: index + 1, id: item.id });
      });
      // People, places, deities, and features mentioned by the matching sources, most mentioned first.
      const counts = new Map();
      for (const id of result.entityIds) counts.set(id, (counts.get(id) || 0) + 2);
      for (const item of result.evidence) for (const id of item.matchedEntities || []) counts.set(id, (counts.get(id) || 0) + 1);
      for (const item of result.evidence) for (const edge of this.archive.adjacency.get(item.id) || []) if (edge.source === item.id && edge.relation === 'mentions') counts.set(edge.target, (counts.get(edge.target) || 0) + 1);
      const topics = [...counts].filter(([id]) => id !== 'maladevi' && this.archive.nodes.get(id)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8)
        .map(([id]) => { const node = this.archive.nodes.get(id); return { id, label: node.label, kind: node.kind }; });
      return { points, topics };
    }
    // Question words plus the aliases of matched entities, e.g. "शिखर" for Shikhara.
    highlightTerms(terms, entityIds) {
      const result = new Map(terms);
      for (const id of entityIds) for (const alias of this.archive.nodes.get(id)?.meta.aliases || []) if (!result.has(normalize(alias))) result.set(normalize(alias), 1);
      return result;
    }
    // Photos and videos for one question. Relevance comes from catalog captions, metadata, and transcripts, never from pixels.
    selectMedia(photoHits, videoHits, terms, options = {}) {
      const order = node => Number(node.meta.catalog_rank ?? node.meta.record) || 1e9;
      const rank = (a, b) => b.score - a.score || order(a.node) - order(b.node) || a.node.id.localeCompare(b.node.id);
      const strong = list => list.filter(item => item.score >= list[0].score * .3);
      const photos = [], seen = new Set();
      for (const hit of strong(photoHits.sort(rank))) {
        const key = hit.node.meta.source_url || hit.node.label;
        if (seen.has(key)) continue;
        seen.add(key); photos.push(hit);
      }
      const videos = strong([...videoHits.values()].map(hit => ({ ...hit, node: this.archive.nodes.get(hit.id), score: hit.catalogScore + hit.momentScore }))
        .filter(hit => hit.node).sort(rank));
      const record = ({ node }) => ({ id: node.id, label: node.label, kind: node.kind, text: node.text, meta: node.meta });
      return {
        photos: photos.slice(0, options.photoLimit || 12).map(record), photoCount: photos.length,
        videos: videos.slice(0, options.videoLimit || 4).map(hit => {
          if (!hit.moment) return { ...record(hit), moment: null };
          const found = locate(hit.moment.text, terms);
          return { ...record(hit), moment: { id: hit.moment.id, locator: hit.moment.meta.locator, excerpt: found.excerpt,
            timestamp: found.timestamp || hit.moment.meta.timestamp, seconds: found.timestamp ? found.seconds : hit.moment.meta.seconds } };
        }),
        videoCount: videos.length,
      };
    }
    graph(result, maxNodes = 65) {
      // The photos and videos shown in the chat join the matching sources.
      const items = [...result.evidence, ...(result.media?.photos.slice(0, 6) || []), ...(result.media?.videos || [])];
      const ids = new Set(items.map(item => item.id)), edges = new Map();
      for (const item of items) {
        const links = this.archive.adjacency.get(item.id) || [];
        const ranked = links.slice().sort((a, b) => (result.entityIds.includes(b.target) ? 1 : 0) - (result.entityIds.includes(a.target) ? 1 : 0));
        for (const edge of ranked) {
          const other = edge.source === item.id ? edge.target : edge.source;
          const node = this.archive.nodes.get(other);
          if (!node || node.kind === 'archive') continue;
          if (ids.size >= maxNodes && !ids.has(other)) continue;
          ids.add(other); edges.set(edge.id, edge);
        }
      }
      for (const edge of this.archive.data.edges) if (ids.has(edge.source) && ids.has(edge.target) && edge.meta.class === 'assertion') edges.set(edge.id, edge);
      return { nodes: [...ids].map(id => this.archive.short(this.archive.nodes.get(id))), edges: [...edges.values()], query: result.question, focus: null };
    }
  }
  root.ArchiveRetrieval = ArchiveRetrieval;
  if (typeof module !== 'undefined' && module.exports) module.exports = ArchiveRetrieval;
})(globalThis);
