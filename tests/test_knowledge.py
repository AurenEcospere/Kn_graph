import json
import threading
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

from ingest import DB, DEFAULT_ARCHIVE, chunk_lines, stable_id
from knowledge import Knowledge
from server import create_server, within


class ArchiveIntegrityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.store = Knowledge()

    @classmethod
    def tearDownClass(cls):
        cls.store.close()

    def test_all_source_text_lines_preserved_at_correct_locations(self):
        for path in DEFAULT_ARCHIVE.rglob('*'):
            if path.suffix not in ('.md', '.txt') or not path.is_file():
                continue
            relative = path.relative_to(DEFAULT_ARCHIVE).as_posix()
            doc = stable_id('document', relative)
            lines = path.read_text(encoding='utf-8-sig').splitlines()
            seen = set()
            rows = self.store.conn.execute("SELECT p.text,p.meta FROM nodes p JOIN edges e ON e.target=p.id WHERE e.source=? AND e.relation='has_passage'", (doc,))
            for row in rows:
                meta = json.loads(row['meta'])
                expected = '\n'.join(lines[meta['line_start'] - 1:meta['line_end']])
                self.assertEqual(expected, row['text'], relative)
                seen.update(range(meta['line_start'], meta['line_end'] + 1))
            nonblank = {i for i, line in enumerate(lines, 1) if line.strip()}
            self.assertTrue(nonblank.issubset(seen), relative)

    def test_assertions_have_exact_quote_in_source(self):
        rows = self.store.conn.execute("SELECT * FROM edges WHERE json_extract(meta,'$.class')='assertion'").fetchall()
        self.assertEqual(len(rows), 20)
        for row in rows:
            edge = self.store.edge(row)
            self.assertTrue(edge['evidence'])
            for id in edge['evidence']:
                evidence = self.store.get(id)
                self.assertIn(edge['meta']['quote'], evidence['text'])
                self.assertEqual(evidence['meta']['path'], edge['meta']['source_path'])
        tentative = next(self.store.edge(r) for r in rows if r['relation'] == 'likely_dedicated_to')
        self.assertIn('likely', tentative['meta']['quote'])

    def test_media_records_and_transcript_link_integrity(self):
        summary = self.store.summary()
        self.assertEqual(summary['by_kind']['photo'], 221)
        self.assertEqual(summary['by_kind']['video'], 86)
        self.assertEqual(summary['by_kind']['transcript'], 45)
        rows = self.store.conn.execute("SELECT * FROM edges WHERE relation='has_transcript'").fetchall()
        self.assertEqual(len(rows), 45)
        for row in rows:
            video, transcript = self.store.get(row['source']), self.store.get(row['target'])
            self.assertTrue((DEFAULT_ARCHIVE / transcript['meta']['path']).is_file())
            self.assertIn(video['meta']['video_id'], transcript['meta']['url'])
        passage = self.store.conn.execute("SELECT n.id FROM nodes n WHERE n.kind='passage' AND json_extract(n.meta,'$.seconds')>0 AND n.id IN (SELECT source FROM edges WHERE relation='transcript_of') LIMIT 1").fetchone()
        selected = self.store.get(passage[0])
        seconds = 0
        for part in map(int, selected['meta']['timestamp'].split(':')):
            seconds = seconds * 60 + part
        self.assertEqual(selected['meta']['seconds'], seconds)
        self.assertIn(selected['meta']['timestamp'], selected['text'])
        self.assertIsNotNone(selected['video'])

    def test_no_inferred_entity_cooccurrence_facts(self):
        entity_kinds = ('monument', 'place', 'person', 'architecture', 'organization', 'deity', 'tradition', 'dynasty', 'topic')
        rows = self.store.conn.execute("SELECT e.* FROM edges e JOIN nodes a ON a.id=e.source JOIN nodes b ON b.id=e.target WHERE a.kind IN (?,?,?,?,?,?,?,?,?) AND b.kind IN (?,?,?,?,?,?,?,?,?)", entity_kinds * 2)
        for row in rows:
            self.assertEqual(json.loads(row['meta'])['class'], 'assertion')

    def test_structured_statements_preserve_literal_source_row(self):
        statements = self.store.conn.execute("SELECT * FROM nodes WHERE kind='statement'").fetchall()
        self.assertGreater(len(statements), 50)
        for row in statements:
            statement = self.store.node(row, full=True)
            meta = statement['meta']
            line = (DEFAULT_ARCHIVE / meta['path']).read_text(encoding='utf-8-sig').splitlines()[meta['line_start'] - 1]
            original = [cell.strip() for cell in line.strip().strip('|').split('|')]
            self.assertEqual(original, [f['value'] for f in meta['fields']])
            support = self.store.conn.execute("SELECT source FROM edges WHERE target=? AND relation='supports_statement'", (row['id'],)).fetchone()
            self.assertIsNotNone(support)
            self.assertIn(line, self.store.get(support[0])['text'])

    def test_only_raw_transcript_passages_have_playback_timestamps(self):
        rows = self.store.conn.execute("SELECT n.meta,parent.kind FROM nodes n JOIN nodes parent ON parent.id=json_extract(n.meta,'$.document') WHERE n.kind='passage' AND json_extract(n.meta,'$.seconds') IS NOT NULL")
        for row in rows:
            self.assertEqual(row['kind'], 'transcript')

    def test_search_english_hindi_punctuation_and_pagination(self):
        for query in ('Chakreshvari', 'मंदिर', 'Gyaraspur', '" OR *', '%', "' --"):
            self.assertIsInstance(self.store.search(query)['items'], list)
        self.assertGreater(self.store.search('Chakreshvari')['total'], 0)
        self.assertGreater(self.store.search('मंदिर')['total'], 0)
        first = self.store.search(kind='photo', limit=20)
        second = self.store.search(kind='photo', limit=20, offset=20)
        self.assertFalse({r['id'] for r in first['items']} & {r['id'] for r in second['items']})

    def test_graph_export_has_no_dangling_nodes_or_evidence(self):
        data = self.store.export()
        ids = {n['id'] for n in data['nodes']}
        self.assertEqual(len(ids), len(data['nodes']))
        for edge in data['edges']:
            self.assertIn(edge['source'], ids)
            self.assertIn(edge['target'], ids)
            self.assertTrue(set(edge['evidence']).issubset(ids))
        graph = self.store.graph(mode='facts')
        self.assertEqual(len(graph['edges']), 20)
        self.assertTrue(all(e['meta'].get('class') == 'assertion' for e in graph['edges']))

    def test_all_indexed_source_files_exist_and_pdf_pages_indexed(self):
        inventory = self.store.setting('inventory')
        self.assertEqual(len(inventory), 93)
        for item in inventory:
            self.assertTrue((DEFAULT_ARCHIVE / item['path']).is_file())
        from pypdf import PdfReader
        pdf = next(DEFAULT_ARCHIVE.rglob('*.pdf'))
        doc = stable_id('document', pdf.relative_to(DEFAULT_ARCHIVE).as_posix())
        pages = {json.loads(row[0])['page'] for row in self.store.conn.execute("SELECT n.meta FROM nodes n JOIN edges e ON n.id=e.target WHERE e.source=? AND e.relation='has_passage'", (doc,))}
        self.assertEqual(pages, set(range(1, len(PdfReader(pdf).pages) + 1)))


class HTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = create_server(0)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f'http://127.0.0.1:{cls.server.server_port}'

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def fetch(self, route):
        with urlopen(self.url + route) as response:
            return response.status, response.headers, response.read()

    def test_api_and_assets(self):
        for path in ('/', '/style.css', '/app.js', '/graph-model.js', '/api/health', '/api/summary', '/api/graph?mode=facts', '/api/search?q=Gyaraspur', '/api/timeline', '/api/node?id=maladevi', '/api/related?id=maladevi&limit=20'):
            with self.subTest(path=path):
                status, headers, body = self.fetch(path)
                self.assertEqual(status, 200)
                self.assertTrue(body)

    def test_invalid_input_and_traversal(self):
        for path, code in (('/api/search?limit=abc', 400), ('/api/node?id=not-a-node', 404), ('/api/not-real', 404), ('/archive/..%2F..%2Fentities.json', 404), ('/..%2Fentities.json', 404)):
            with self.subTest(path=path), self.assertRaises(HTTPError) as result:
                self.fetch(path)
            self.assertEqual(result.exception.code, code)
        self.assertIsNone(within(DEFAULT_ARCHIVE, '../../entities.json'))

    def test_export_download_and_untrusted_archive_html(self):
        status, headers, body = self.fetch('/api/export')
        self.assertIn('attachment', headers['Content-Disposition'])
        self.assertEqual(json.loads(body)['summary']['nodes'], len(json.loads(body)['nodes']))
        _, headers, _ = self.fetch('/archive/01_Master_Reports/COMPLETE_MALADEVI_TEMPLE_ENCYCLOPEDIA.html')
        self.assertIn('sandbox', headers['Content-Security-Policy'])


if __name__ == '__main__':
    unittest.main()
