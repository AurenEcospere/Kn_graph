"""Write the complete graph as portable JSON and CSV files."""
import csv
import json
from pathlib import Path

from ingest import ROOT
from knowledge import Knowledge


def export(directory=ROOT / 'data'):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    store = Knowledge()
    try:
        graph = store.export()
    finally:
        store.close()
    (directory / 'graph.json').write_text(json.dumps(graph, ensure_ascii=False, indent=2), encoding='utf-8')
    for key, columns in [('nodes', ['id', 'label', 'kind', 'text', 'meta']), ('edges', ['id', 'source', 'target', 'relation', 'evidence', 'meta'])]:
        with (directory / (key + '.csv')).open('w', encoding='utf-8-sig', newline='') as file:
            writer = csv.DictWriter(file, fieldnames=columns)
            writer.writeheader()
            for row in graph[key]:
                writer.writerow({column: json.dumps(row[column], ensure_ascii=False) if isinstance(row[column], (dict, list)) else row[column] for column in columns})
    return {key: len(graph[key]) for key in ('nodes', 'edges')}


if __name__ == '__main__':
    print(json.dumps(export()))
