"""Read-only query layer shared by the HTTP API and integrity tests."""
import json
import re
import sqlite3
from collections import Counter

from ingest import DB

STRUCTURAL = {'has_passage', 'contains_document', 'catalogs_reference', 'records_event', 'catalogs_photo', 'catalogs_video'}


class Knowledge:
    def __init__(self, path=DB):
        self.conn = sqlite3.connect(path)
        self.conn.row_factory = sqlite3.Row

    def close(self):
        self.conn.close()

    def setting(self, key):
        return json.loads(self.conn.execute('SELECT value FROM settings WHERE key=?', (key,)).fetchone()[0])

    @staticmethod
    def node(row, full=False):
        if row is None:
            return None
        result = dict(row)
        result['meta'] = json.loads(result['meta'])
        if not full:
            result['excerpt'] = result.pop('text')[:320]
        return result

    @staticmethod
    def edge(row):
        result = dict(row)
        result['evidence'] = json.loads(result['evidence'])
        result['meta'] = json.loads(result['meta'])
        return result

    def summary(self):
        return self.setting('summary')

    def get(self, id):
        node = self.node(self.conn.execute('SELECT * FROM nodes WHERE id=?', (id,)).fetchone(), full=True)
        if node is None:
            return None
        if node['kind'] in ('document', 'transcript'):
            node['passage_count'] = self.conn.execute("SELECT count(*) FROM edges WHERE source=? AND relation='has_passage'", (id,)).fetchone()[0]
        meta = node['meta']
        if node['kind'] in ('passage', 'statement') and meta.get('document'):
            parent = self.node(self.conn.execute('SELECT * FROM nodes WHERE id=?', (meta['document'],)).fetchone())
            node['parent'] = parent
            video = self.conn.execute("SELECT source FROM edges WHERE target=? AND relation='has_transcript'", (meta['document'],)).fetchone()
            if video:
                node['video'] = self.node(self.conn.execute('SELECT * FROM nodes WHERE id=?', (video[0],)).fetchone())
        rows = self.conn.execute('SELECT relation,count(*) as count FROM edges WHERE source=? OR target=? GROUP BY relation', (id, id)).fetchall()
        node['connections'] = [dict(row) for row in rows]
        return node

    def search(self, query='', kind='', limit=40, offset=0):
        limit, offset = max(1, min(limit, 100)), max(0, offset)
        terms = re.findall(r'[^\W_]+', query, re.UNICODE)
        params = []
        if query.strip():
            # LIKE complements FTS tokenization for Hindi combining marks and literal punctuation.
            where = '(n.label LIKE ? ESCAPE \'\\\' OR n.text LIKE ? ESCAPE \'\\\')'
            literal = query.replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
            params = ['%' + literal + '%'] * 2
            if terms and all(t.isascii() for t in terms):
                match = ' AND '.join('"' + t + '"*' for t in terms[:16])
                where = '(' + where + ' OR n.id IN (SELECT id FROM search WHERE search MATCH ?))'
                params.append(match)
        else:
            where = '1=1'
        if kind:
            where += ' AND n.kind=?'
            params.append(kind)
        total = self.conn.execute('SELECT count(*) FROM nodes n WHERE ' + where, params).fetchone()[0]
        order = "CASE n.kind WHEN 'monument' THEN 0 WHEN 'person' THEN 1 WHEN 'place' THEN 1 WHEN 'architecture' THEN 1 WHEN 'event' THEN 2 WHEN 'document' THEN 3 WHEN 'transcript' THEN 3 WHEN 'passage' THEN 5 ELSE 4 END,n.label"
        rows = self.conn.execute('SELECT n.* FROM nodes n WHERE ' + where + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?', params + [limit, offset]).fetchall()
        return {'items': [self.node(r) for r in rows], 'total': total, 'offset': offset, 'limit': limit}

    def related(self, id, relation='', limit=60, offset=0):
        where = '(e.source=? OR e.target=?)'
        params = [id, id]
        if relation:
            where += ' AND e.relation=?'
            params.append(relation)
        total = self.conn.execute('SELECT count(*) FROM edges e WHERE ' + where, params).fetchone()[0]
        rows = self.conn.execute("SELECT e.* FROM edges e WHERE " + where + " ORDER BY CASE WHEN json_extract(e.meta,'$.class')='assertion' THEN 0 WHEN relation='mentions' THEN 2 WHEN relation='has_passage' THEN 3 ELSE 1 END,e.rowid LIMIT ? OFFSET ?", params + [max(1, min(limit, 100)), max(0, offset)]).fetchall()
        ids = {r['target'] if r['source'] == id else r['source'] for r in rows}
        nodes = [self.node(self.conn.execute('SELECT * FROM nodes WHERE id=?', (other,)).fetchone()) for other in ids]
        return {'nodes': nodes, 'edges': [self.edge(r) for r in rows], 'total': total, 'offset': offset}

    def graph(self, focus='', mode='overview', limit=100):
        limit = max(10, min(limit, 200))
        if focus:
            selected = self.get(focus)
            if selected is None:
                return None
            connections = self.related(focus, limit=limit - 1)
            edges = connections['edges']
            nodes = [selected] + connections['nodes']
            return {'nodes': nodes, 'edges': edges, 'total_connections': connections['total'], 'truncated': connections['total'] > len(edges), 'focus': focus}
        edges = [self.edge(r) for r in self.conn.execute("SELECT * FROM edges WHERE json_extract(meta,'$.class')='assertion'")]
        if mode != 'facts':
            # One best-supported passage per entity; does not imply a factual entity relationship.
            for entity in self.conn.execute("SELECT id FROM nodes WHERE kind NOT IN ('archive','passage','document','transcript','photo','video','event','reference','statement') AND id!='maladevi' ORDER BY label"):
                row = self.conn.execute("SELECT e.* FROM edges e JOIN nodes p ON p.id=e.source WHERE e.target=? AND e.relation='mentions' AND p.kind='passage' ORDER BY length(p.text) DESC LIMIT 1", (entity[0],)).fetchone()
                if row:
                    edges.append(self.edge(row))
                    doc = self.conn.execute("SELECT e.* FROM edges e WHERE e.target=? AND e.relation='has_passage'", (row['source'],)).fetchone()
                    if doc:
                        edges.append(self.edge(doc))
        selected_ids = {'maladevi'}
        result_edges = []
        for edge in edges:
            additions = {edge['source'], edge['target']} - selected_ids
            if len(selected_ids) + len(additions) <= limit:
                selected_ids.update(additions)
                result_edges.append(edge)
        nodes = [self.node(self.conn.execute('SELECT * FROM nodes WHERE id=?', (id,)).fetchone()) for id in sorted(selected_ids)]
        return {'nodes': nodes, 'edges': result_edges, 'truncated': len(result_edges) < len(edges), 'focus': None}

    def timeline(self):
        rows = self.conn.execute("SELECT * FROM nodes WHERE kind='event' ORDER BY CAST(json_extract(meta,'$.sort_year') AS INTEGER),json_extract(meta,'$.sort_date')").fetchall()
        return {'items': [self.node(r, full=True) for r in rows]}

    def export(self):
        return {'summary': self.summary(), 'inventory': self.setting('inventory'), 'nodes': [self.node(r, full=True) for r in self.conn.execute('SELECT * FROM nodes')],
                'edges': [self.edge(r) for r in self.conn.execute('SELECT * FROM edges')]}
