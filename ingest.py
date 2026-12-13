"""Rebuild a provenance-first SQLite graph. Does not contact external services."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sqlite3
from collections import Counter
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_ARCHIVE = ROOT / 'Maladevi Temple Gyaraspur - Complete Research Archive'
DB = ROOT / 'data' / 'knowledge.sqlite'


def stable_id(kind, value):
    return kind + ':' + hashlib.sha256(str(value).encode('utf-8')).hexdigest()[:20]


class ReadableHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.hidden = [], 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.hidden += 1
        if tag in ('p', 'div', 'section', 'tr', 'li', 'br', 'h1', 'h2', 'h3', 'h4'):
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.hidden = max(0, self.hidden - 1)
        if tag in ('p', 'div', 'section', 'tr', 'li', 'h1', 'h2', 'h3', 'h4'):
            self.parts.append('\n')

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def chunk_lines(text, max_chars=1400):
    """Contiguous non-overlapping lines; preserve every nonblank source line."""
    lines = text.splitlines()
    start, block, heading = 1, [], ''
    for number, line in enumerate(lines, 1):
        new_heading = line.lstrip().startswith('#')
        if block and (sum(len(x) + 1 for x in block) + len(line) > max_chars or new_heading):
            if any(x.strip() for x in block):
                yield start, number - 1, heading, '\n'.join(block)
            block = []
        if not block:
            start = number
        if new_heading:
            heading = line.lstrip('# ').strip()
        block.append(line)
    if block and any(x.strip() for x in block):
        yield start, len(lines), heading, '\n'.join(block)


def schema(conn):
    conn.executescript('''
    CREATE TABLE nodes(id TEXT PRIMARY KEY,label TEXT NOT NULL,kind TEXT NOT NULL,text TEXT NOT NULL,meta TEXT NOT NULL);
    CREATE TABLE edges(id TEXT PRIMARY KEY,source TEXT NOT NULL REFERENCES nodes(id),target TEXT NOT NULL REFERENCES nodes(id),relation TEXT NOT NULL,evidence TEXT NOT NULL,meta TEXT NOT NULL);
    CREATE INDEX edge_source ON edges(source);
    CREATE INDEX edge_target ON edges(target);
    CREATE INDEX edge_relation ON edges(relation);
    CREATE INDEX node_kind ON nodes(kind);
    CREATE VIRTUAL TABLE search USING fts5(id UNINDEXED,label,text,tokenize='unicode61 remove_diacritics 2');
    CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    ''')


class Builder:
    def __init__(self, archive, conn):
        self.archive, self.conn = archive, conn
        self.entities = json.loads((ROOT / 'entities.json').read_text(encoding='utf-8'))
        self.patterns = [(e['id'], re.compile(r'(?<!\w)(?:' + '|'.join(re.escape(a) for a in sorted(e['aliases'], key=len, reverse=True)) + r')(?!\w)', re.I)) for e in self.entities]
        self.documents, self.passages, self.inventory = {}, {}, []
        self.url_nodes = {}
        self.extraction_warnings = []
        self.node('archive', 'Maladevi Research Archive', 'archive', 'Local research archive. Statements retain the archive’s wording and are not independently reverified.', {'path': str(archive)})
        for e in self.entities:
            self.node(e['id'], e['label'], e['kind'], 'Named entity found by explicit alias matching in the archive. Inspect passages for context.', {'aliases': e['aliases'], 'method': 'curated_alias_match'})

    def node(self, id, label, kind, text='', meta=None):
        self.conn.execute('INSERT INTO nodes VALUES(?,?,?,?,?)', (id, label, kind, text, json.dumps(meta or {}, ensure_ascii=False)))
        self.conn.execute('INSERT INTO search VALUES(?,?,?)', (id, label, text))
        return id

    def edge(self, source, target, relation, evidence=None, meta=None):
        if source == target:
            return
        id = stable_id('edge', f'{source}|{target}|{relation}')
        self.conn.execute('INSERT OR IGNORE INTO edges VALUES(?,?,?,?,?,?)',
                          (id, source, target, relation, json.dumps(evidence or [], ensure_ascii=False), json.dumps(meta or {}, ensure_ascii=False)))

    def mentions(self, id, text, evidence):
        for entity, pattern in self.patterns:
            match = pattern.search(text)
            if match:
                self.edge(id, entity, 'mentions', evidence, {'matched_alias': match.group(), 'method': 'literal_alias_match', 'meaning': 'Textual mention only; no factual relationship inferred.'})

    def add_passages(self, doc, text, path, page=None, transcript=False, extracted=False):
        for start, end, heading, content in chunk_lines(text, 1000 if transcript else 1400):
            pid = stable_id('passage', f'{doc}:{page}:{start}:{end}')
            stamps = re.findall(r'^\[(\d{1,2}:\d{2}(?::\d{2})?)\]', content, re.M) if transcript else []
            seconds = None
            if stamps:
                seconds = 0
                for component in map(int, stamps[0].split(':')):
                    seconds = seconds * 60 + component
            locator = f'Page {page}' if page else (f'{stamps[0]}–{stamps[-1]}' if stamps else f'Lines {start}–{end}')
            meta = {'document': doc, 'path': path, 'line_start': start, 'line_end': end, 'heading': heading, 'page': page,
                    'timestamp': stamps[0] if stamps else None, 'seconds': seconds, 'locator': locator,
                    'locator_type': 'pdf_page' if page else ('extracted_text_lines' if extracted else 'source_lines')}
            self.node(pid, (heading[:100] or self.documents[doc]['label']) + ' · ' + locator, 'passage', content, meta)
            self.edge(doc, pid, 'has_passage', [pid])
            self.mentions(pid, content, [pid])
            self.passages.setdefault(doc, []).append({'id': pid, 'text': content, 'meta': meta})

    def ingest_documents(self):
        for path in sorted(self.archive.rglob('*')):
            if not path.is_file():
                continue
            relative = path.relative_to(self.archive).as_posix()
            self.inventory.append({'path': relative, 'bytes': path.stat().st_size, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()})
            if path.suffix.lower() not in ('.md', '.txt', '.html', '.pdf'):
                continue
            doc = stable_id('document', relative)
            transcript = path.suffix == '.txt'
            label = path.stem.replace('_', ' ')
            text = ''
            if path.suffix != '.pdf':
                text = path.read_text(encoding='utf-8-sig')
                if transcript:
                    title = re.search(r'^Title:\s*(.+)', text, re.M)
                    label = title.group(1) if title else label
                elif path.suffix == '.md':
                    title = re.search(r'^#\s+(.+)', text, re.M)
                    label = title.group(1) if title else label
                else:
                    parser = ReadableHTML()
                    parser.feed(text)
                    text = '\n'.join(line.strip() for line in ''.join(parser.parts).splitlines() if line.strip())
            meta = {'path': relative, 'format': path.suffix[1:], 'collection': path.parts[-2], 'bytes': path.stat().st_size,
                    'sha256': self.inventory[-1]['sha256'], 'extraction': 'pdf_text' if path.suffix == '.pdf' else ('html_visible_text' if path.suffix == '.html' else 'original_text')}
            if transcript:
                url = re.search(r'^URL:\s*(\S+)', text, re.M)
                language = re.search(r'^Transcript Language:\s*(.+)', text, re.M)
                meta.update({'url': url.group(1) if url else '', 'language': language.group(1) if language else '', 'auto_generated': 'auto via' in text[:900]})
            if path.stem.startswith('COMPLETE_MALADEVI'):
                meta['rendition_group'] = 'encyclopedia'
            self.node(doc, label, 'transcript' if transcript else 'document', '', meta)
            self.documents[doc] = {'path': relative, 'label': label, 'text': text}
            self.edge('archive', doc, 'contains_document', meta={'source_path': relative})
            if path.suffix == '.pdf':
                from pypdf import PdfReader
                reader = PdfReader(path)
                for number, page in enumerate(reader.pages, 1):
                    page_text = page.extract_text() or ''
                    if not page_text.strip():
                        self.extraction_warnings.append({'path': relative, 'page': number, 'reason': 'No extractable text; no OCR performed.'})
                    self.add_passages(doc, page_text, relative, page=number, extracted=True)
            else:
                self.add_passages(doc, text, relative, transcript=transcript, extracted=path.suffix == '.html')

    def records(self):
        refs = json.loads((self.archive / '04_References_and_Bibliography/Master_References_Catalog.json').read_text(encoding='utf-8-sig'))
        timeline = json.loads((self.archive / '02_Complete_Timeline/Master_Timeline_Data.json').read_text(encoding='utf-8-sig'))
        for row in refs:
            path = '04_References_and_Bibliography/Master_References_Catalog.json'
            rid = row['ref_id']
            self.node(rid, row['title'], 'reference', row['key_contribution'], {**row, 'path': path, 'record': rid})
            self.edge('archive', rid, 'catalogs_reference', meta={'source_path': path, 'record': rid})
            self.mentions(rid, json.dumps(row, ensure_ascii=False), [rid])
            self.url_nodes.setdefault(row['url'].rstrip('/'), []).append(rid)
        for i, row in enumerate(timeline, 1):
            path = '02_Complete_Timeline/Master_Timeline_Data.json'
            eid = stable_id('event', f'{i}:{row["title"]}')
            self.node(eid, row['title'], 'event', row['details'], {**row, 'path': path, 'record': i, 'status_note': 'Status is the archive’s supplied classification, not independent verification.'})
            self.edge('archive', eid, 'records_event', meta={'source_path': path, 'record': i})
            self.mentions(eid, json.dumps(row, ensure_ascii=False), [eid])
            for rid in self.url_nodes.get(row['source_url'].rstrip('/'), []):
                self.edge(eid, rid, 'cites', [eid], {'method': 'exact_catalog_url'})
        with (self.archive / '06_Videos_Archive/VIDEOS_MANIFEST_AND_METADATA.csv').open(encoding='utf-8-sig', newline='') as file:
            videos = list(csv.DictReader(file))
        for row in videos:
            path = '06_Videos_Archive/VIDEOS_MANIFEST_AND_METADATA.csv'
            vid = 'video:' + row['video_id']
            transcript = self.archive / '03_Interviews_Transcripts_and_Statements/transcripts_raw' / row['transcript_file'] if row['transcript_file'] else None
            thumbs = sorted((self.archive / '06_Videos_Archive/video_thumbnails').glob('*_' + row['video_id'] + '_*.jpg'))
            local_videos = [p for p in self.archive.rglob('*' + row['video_id'] + '*') if p.suffix.lower() in ('.mp4', '.webm', '.mkv', '.mov')]
            meta = {**row, 'path': path, 'record': row['video_id'], 'local_file': local_videos[0].relative_to(self.archive).as_posix() if local_videos else None,
                    'thumbnail': thumbs[0].relative_to(self.archive).as_posix() if thumbs else None, 'local_transcript': bool(transcript and transcript.is_file()),
                    'availability': 'local' if local_videos else 'external_link_only'}
            self.node(vid, row['title'], 'video', row['description_excerpt'], meta)
            self.edge('archive', vid, 'catalogs_video', meta={'source_path': path, 'record': row['video_id']})
            self.mentions(vid, row['title'] + '\n' + row['description_excerpt'], [vid])
            if transcript and transcript.is_file():
                doc = stable_id('document', transcript.relative_to(self.archive).as_posix())
                self.edge(vid, doc, 'has_transcript', [vid], {'method': 'explicit_transcript_filename'})
                for passage in self.passages.get(doc, []):
                    self.edge(passage['id'], vid, 'transcript_of', [passage['id']], {'seconds': passage['meta']['seconds']})
            for rid in self.url_nodes.get(row['url'].rstrip('/'), []):
                self.edge(vid, rid, 'same_source_url', [vid, rid])
        with (self.archive / '05_Images_Archive/IMAGES_MANIFEST_AND_ATTRIBUTIONS.csv').open(encoding='utf-8-sig', newline='') as file:
            for number, row in enumerate(csv.DictReader(file), 1):
                path = '05_Images_Archive/IMAGES_MANIFEST_AND_ATTRIBUTIONS.csv'
                relative = '05_Images_Archive/' + row['folder'] + '/' + row['filename']
                pid = stable_id('photo', relative)
                local = (self.archive / relative).is_file()
                meta = {**row, 'path': path, 'record': number, 'expected_path': relative, 'local_file': relative if local else None,
                        'availability': 'local' if local else 'external_link_only', 'analysis': 'catalog_caption_only; image pixels not analyzed'}
                self.node(pid, row['caption'].split(' | ')[0] or row['filename'], 'photo', row['caption'], meta)
                self.edge('archive', pid, 'catalogs_photo', meta={'source_path': path, 'record': number})
                self.mentions(pid, row['caption'], [pid])

    def table_statements(self):
        """Import report table rows literally, without inferring a subject or predicate."""
        for doc, document in self.documents.items():
            if not document['path'].startswith(('01_Master_Reports/', '03_Interviews_Transcripts_and_Statements/')) or not document['path'].endswith('.md'):
                continue
            heading, headers, table_number = '', [], 0
            for number, line in enumerate(document['text'].splitlines(), 1):
                if line.startswith('#'):
                    heading = line.lstrip('# ').strip()
                if not line.strip().startswith('|'):
                    headers = []
                    continue
                cells = [cell.strip() for cell in line.strip().strip('|').split('|')]
                if all(re.fullmatch(r'[:\-\s]+', cell or '-') for cell in cells):
                    continue
                if not headers:
                    headers, table_number = cells, table_number + 1
                    continue
                evidence = [p['id'] for p in self.passages.get(doc, []) if p['meta']['line_start'] <= number <= p['meta']['line_end']]
                if not evidence:
                    raise ValueError(f'No passage for table row {document["path"]}:{number}')
                sid = stable_id('statement', f'{doc}:{number}')
                fields = [{'field': headers[i] if i < len(headers) else f'Column {i + 1}', 'value': value} for i, value in enumerate(cells)]
                label = re.sub(r'[*`]', '', headers[0] + ': ' + cells[0])
                text = '\n'.join(item['field'] + ': ' + item['value'] for item in fields)
                self.node(sid, label, 'statement', text, {'path': document['path'], 'document': doc, 'line_start': number, 'line_end': number,
                          'heading': heading, 'locator': f'Line {number}', 'fields': fields, 'table': table_number,
                          'method': 'literal_table_row', 'interpretation': 'A source-reported table entry. No subject, truth status, or semantic relationship inferred.'})
                self.edge(doc, sid, 'reports_statement', evidence, {'method': 'literal_table_row'})
                for pid in evidence:
                    self.edge(pid, sid, 'supports_statement', [pid])
                self.mentions(sid, text, evidence)

    def assertions(self):
        for assertion in json.loads((ROOT / 'assertions.json').read_text(encoding='utf-8')):
            doc = next((id for id, row in self.documents.items() if Path(row['path']).name == assertion['file']), None)
            evidence = [p['id'] for p in self.passages.get(doc, []) if assertion['quote'] in p['text']]
            if not evidence:
                raise ValueError('Assertion has no exact supporting passage: ' + str(assertion))
            self.edge(assertion['source'], assertion['target'], assertion['relation'], evidence,
                      {'class': 'assertion', 'method': 'reviewed_explicit_archive_statement', 'quote': assertion['quote'],
                       'verification': 'archive_statement_not_independently_reverified', 'source_path': self.documents[doc]['path']})

    def citations(self):
        for doc, passages in self.passages.items():
            for passage in passages:
                urls = re.findall(r'https?://[^\s<>\]\)\|"\*]+', passage['text'])
                for url in urls:
                    for rid in self.url_nodes.get(url.rstrip('/.,;'), []):
                        self.edge(passage['id'], rid, 'links_to_reference', [passage['id']], {'method': 'exact_catalog_url'})

    def finish(self):
        # Drop dictionary entries without actual mentions or explicit supported assertions.
        self.conn.execute("DELETE FROM search WHERE id IN (SELECT id FROM nodes WHERE kind NOT IN ('archive','document','transcript','passage','reference','photo','video','event') AND id NOT IN (SELECT target FROM edges) AND id NOT IN (SELECT source FROM edges))")
        self.conn.execute("DELETE FROM nodes WHERE kind NOT IN ('archive','document','transcript','passage','reference','photo','video','event') AND id NOT IN (SELECT target FROM edges) AND id NOT IN (SELECT source FROM edges)")
        counts = dict(self.conn.execute('SELECT kind,count(*) FROM nodes GROUP BY kind'))
        assertions = self.conn.execute("SELECT count(*) FROM edges WHERE json_extract(meta,'$.class')='assertion'").fetchone()[0]
        report = {'archive': str(self.archive), 'built_at': datetime.now(timezone.utc).isoformat(), 'source_files': len(self.inventory), 'nodes': sum(counts.values()),
                  'edges': self.conn.execute('SELECT count(*) FROM edges').fetchone()[0], 'by_kind': counts, 'explicit_assertions': assertions,
                  'photo_files_local': self.conn.execute("SELECT count(*) FROM nodes WHERE kind='photo' AND json_extract(meta,'$.local_file') IS NOT NULL").fetchone()[0],
                  'video_files_local': self.conn.execute("SELECT count(*) FROM nodes WHERE kind='video' AND json_extract(meta,'$.local_file') IS NOT NULL").fetchone()[0],
                  'local_thumbnails': self.conn.execute("SELECT count(*) FROM nodes WHERE kind='video' AND json_extract(meta,'$.thumbnail') IS NOT NULL").fetchone()[0],
                  'extraction_warnings': self.extraction_warnings,
                  'methodology': ['All Markdown and transcript nonblank lines preserved in passages; HTML visible text and extractable PDF page text indexed separately.',
                                  'Report-table rows become structured source statements, preserving column labels and values with exact source-line evidence.',
                                  'Entity mentions use a reviewed alias dictionary. Co-occurrence never creates a factual entity-to-entity edge.',
                                  'Explicit assertions require an exact source quote; tentative claims keep their qualification.',
                                  'Catalog metadata is imported as supplied. Photo pixels and video audio/frames have not been analyzed.',
                                  'Source verification labels and dates are archive claims, not independently reverified facts. Duplicate document renditions remain separate sources.']}
        self.conn.execute('INSERT INTO settings VALUES(?,?)', ('summary', json.dumps(report, ensure_ascii=False)))
        self.conn.execute('INSERT INTO settings VALUES(?,?)', ('inventory', json.dumps(self.inventory, ensure_ascii=False)))
        self.conn.commit()
        return report


def build(archive=DEFAULT_ARCHIVE, output=DB):
    archive, output = Path(archive).resolve(), Path(output)
    if not archive.is_dir():
        raise FileNotFoundError(archive)
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix('.building.sqlite')
    if temporary.exists():
        temporary.unlink()
    with sqlite3.connect(temporary) as conn:
        conn.execute('PRAGMA foreign_keys=ON')
        schema(conn)
        builder = Builder(archive, conn)
        builder.ingest_documents()
        builder.records()
        builder.table_statements()
        builder.assertions()
        builder.citations()
        report = builder.finish()
        if conn.execute('PRAGMA foreign_key_check').fetchall():
            raise ValueError('Graph contains dangling relationships')
    conn.close()
    temporary.replace(output)
    (output.parent / 'coverage.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    return report


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--archive', type=Path, default=DEFAULT_ARCHIVE)
    parser.add_argument('--output', type=Path, default=DB)
    args = parser.parse_args()
    print(json.dumps(build(args.archive, args.output), ensure_ascii=False, indent=2))
