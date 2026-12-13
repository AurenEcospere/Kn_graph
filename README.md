# Maladevi Knowledge Atlas

A local knowledge graph of the Maladevi Temple research archive. The priority is complete text coverage, traceable evidence, and honest relationship types. The original archive is read only and remains unchanged.

Double-click **start.bat** to open the application at **http://127.0.0.1:8765**. The app runs as an independent background process; its launcher window can close. Running the launcher again reuses the existing server. Double-click **stop.bat** to stop it. Graph browsing and source search require no API key or hosted model. Optional AI answers use your Packet.ai or Cohere account. The first launch installs the single Python dependency if needed.

If an already-open page reports that its local server is offline, run `start.bat` and click **Reconnect**. Server logs are in `.run/server-8765.log`.

After the page shows **Saved archive · ready offline**, the browser has cached the app and the complete graph. Search, node expansion, source reading, timeline, and Back/Forward use that local snapshot and continue to work if the Python server stops, including after reopening the page. Original files and uncached local thumbnails still need the server; external photo/video links need their respective remote sites. Clearing this site's browser storage removes the saved copy. A successful online page load refreshes the snapshot from the current archive.

From PowerShell:

```powershell
.\.venv\Scripts\python.exe launch.py
```

For a clean installation, Python 3.11 or later is required:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py --open
```

## What is included

- All 12 Markdown documents, 45 raw transcripts, two HTML documents, and the encyclopedia PDF, imported into source-located passages.
- All 69 timeline events, 79 bibliography records, 221 photo catalog entries, and 86 video catalog entries, preserving their supplied fields.
- Report-table rows imported as structured source statements, including column labels, values, document context, and source-line evidence.
- A curated alias dictionary connecting named people, places, dynasties, deities, architectural elements, organizations, and topics to passages and records.
- Twenty explicit relationships reviewed against exact source quotations. Tentative statements, such as “likely dedicated to,” retain their qualification.
- All 45 transcript-to-video links and 25 local video thumbnails. Transcript passages have start timestamps and timestamped YouTube links.
- Source-file hashes and a coverage report in `data/coverage.json`.

There are **no original photo or video files** in this workspace copy. Media records preserve source URLs, attribution, captions, and local availability. In the inspector, a full image loads from its external source only when requested. Chat answers show small previews of matching photos (330 px Wikimedia thumbnails where available) and YouTube thumbnails for videos without a local one. These previews load from those sites automatically, without a referrer. No photo pixels, video frames, audio, or document illustrations have been interpreted. Remote links have not been checked for current availability.

## Using the graph

1. **Explicit relationships** shows the reviewed facts about Maladevi Temple. Clicking a node expands its connections directly into the current drawing and opens its source inspector. Click a factual edge to open its supporting source passage.
2. **Evidence map** connects entities, passages, and source documents. Dashed links indicate textual mentions or passage containment. A mention is not a factual relationship between entities.
3. Use **Search the knowledge** for English or Hindi names and phrases. Filter by type to find passages, events, statements, references, photos, and videos.
4. Keep clicking nodes to expand outward while retaining the nodes already opened. Repeated clicks or **Expand more** load additional connections in batches. **Reset graph** restores the overview. The drawing is bounded at 250 nodes; the inspector supports relation filtering and pagination for the complete set.
   **Back** undoes the last graph action and **Forward** restores it. Navigation keeps the last 40 graph views, including loaded nodes and relationships, open source groups, source pagination, branch focus, selected source, layout positions, and pan/zoom. Opening a different branch after going back starts a new forward path. Resetting and changing graph grouping can also be undone.
   Unopened source passages are grouped into count bubbles by parent and content type. Click a bubble to reveal its sources; **Collapse source groups** restores the compact view. The visible/loaded counters distinguish grouped drawings from the actual loaded data. **Focus selected** zooms to a node’s neighborhood. Labels are placed only where they fit; hover a node to highlight its direct connections and reveal its label. Grouping changes the drawing only, not the stored graph or exported evidence.
   Clicking a node sets persistent branch focus: the clicked node and its expanded neighbors remain sharp while unrelated graph content blurs. Opening a count bubble focuses the parent and revealed sources and opens the first passage in the reading pane. **Show all** clears focus. The pane displays readable headings, emphasis, lists, blockquotes, code, and tables directly. **Previous/Next** navigates the opened source group without changing its graph focus. Original files remain accessible through **Open source file**.
5. **Source library** includes a structured-statements filter for table properties and measurements. Open a document and filter its connections by “has passage” to browse its complete text.
6. **Historical timeline** keeps supplied dates and statuses. **Photos & videos** includes metadata, attribution, source links, thumbnails, and transcript links.
7. **Coverage & methods** explains the import rules and limitations. Export the complete graph using the header button.

The default drawing is a subset, not the whole graph rendered simultaneously. Selecting a node does not imply that the statement it mentions is true. All archive claims, source classifications, disputed interpretations, planned dates, and automatic transcripts are retained as supplied; they are not independently reverified. Different renditions can repeat the same material. No co-occurrence-based factual links or invented confidence scores are generated.

This is a complete **indexed provenance graph** of the supplied text and metadata with a smaller reviewed factual layer. It is **not exhaustive semantic extraction** of every proposition in the archive. Entity matching is dictionary based; unlisted entities remain discoverable through full-text search. The complete literal text remains available as evidence even when it has no recognized entity.

## Chat, search, and question graphs

Open **Chat & search** in the left navigation. **Search sources** retrieves passages, table statements, events, references, photo/video catalog records, and timestamped transcript passages from the saved archive. English and Hindi text are supported. It uses local keyword ranking, aliases, and limited follow-up context; it is not semantic embedding search. Misspelled words are matched to the closest word that appears in at least three archive records. For example, “refrence fcareved” searches for “reference carved”, and “shikara” also searches for “shikhara”. The answer shows each correction. Words the app already knows, such as “murti” and entity names, are never corrected. Words shorter than six letters are not corrected either, because they are usually real words the archive simply doesn't use (“talks”, “price”). Common Hinglish words are understood too. Filler words such as “ka”, “kya”, “hai” and “dikhao” are ignored. “Itihas”, “shilalekh”, “nirman/bana”, and “garbh grih” count as history, inscriptions, construction, and garbhagriha. A question with no topic of its own continues the previous topic, for example “what about videos?” or “and the jali?”. Questions about things the archive doesn't cover, such as weather or ticket prices, can still match their other words, such as “Gyaraspur”. Search shows those matches, and Ask mode says the sources don't answer the question. Search results show actual archive excerpts rather than generated answers.

Each answer, in either mode, also shows the **photos and videos that match that question**. For example, “tell me more about the murti” or “मूर्ति के बारे में बताओ” shows sculpture photos of Tirthankaras, Yakshis, and deities. It also shows videos whose transcripts discuss the sculptures, each with a quote and a **Watch at mm:ss** link to that point. Matching uses catalog captions and folders, video titles and categories, linked entities, and timestamped transcripts. The images and video frames themselves are not analyzed. Words like “murti”, “idol”, “statue”, “sculpture”, “मूर्ति” and “प्रतिमा” are treated as the same word. “Photo” or “video” alone does not make a record relevant. “Show me photos” lists the catalog, while “photos of the shikhara” and follow-ups such as “show me photos of it” narrow it to the topic. Up to 12 photos (6 at first) and 4 videos appear, with credit and license under each photo. Questions without matching media show none. Click a photo or video to open its record, attribution, and full source in Details.

Each result or AI answer has a **View graph** button. It opens the matching evidence, the photos and videos shown with the answer, their linked entities/documents, and existing reviewed relationships. It never saves model-generated claims as graph facts. With **Show each question in the graph** checked (the default, remembered per browser), the graph switches to each question's graph as soon as sources are found, before any AI answer arrives. Uncheck it to change the graph only with **View graph**. Either way, the in-canvas Back arrow restores the previous view. Source buttons and answer citations open the formatted evidence in Details; returning to Chat retains the conversation. Conversations are kept in the current tab's memory and reset on reload or New conversation.

For AI answers, click **Connect AI**, choose **Packet.ai** or **Cohere**, enter the model ID available in your account and your API key, then save. Choose **Ask Packet.ai** (or **Ask Cohere**) to chat. The connection is tested by your first question, not by saving settings. The server sends the question, up to four previous answered turns (with their old citation numbers removed), and up to eight retrieved excerpts (at most 6,500 characters each) to the selected provider.

- **Packet.ai** (Token Factory, keys from [dash.packet.ai](https://dash.packet.ai)) uses its OpenAI-compatible endpoint `https://api.packet.ai/v1/chat/completions`. The dialog suggests the models listed on [packet.ai/token-factory](https://packet.ai/token-factory): `nvidia/DeepSeek-V4.1-Flash-NVFP4` (the default), `MiniMaxAI/MiniMax-M3.1-Flash`, and `Qwen/Qwen2.5-1.5B-Instruct`. The excerpts are sent as numbered `<source>` blocks, and the model is asked to cite them as `[1]`, `[2]`. Markers that do not name a supplied source are removed. The remaining markers become clickable source numbers. Unlike Cohere's, these citations are written by the model rather than returned as checked character spans. Reasoning text in `<think>` tags is removed.
- **Cohere** uses `https://api.cohere.com/v2/chat`. Native Cohere citations are checked against the supplied source IDs and shown as clickable source numbers. The adapter follows the [Cohere v2 Chat API](https://docs.cohere.com/v2/reference/chat) and [document citation format](https://docs.cohere.com/v2/docs/rag-citations).

Answers may still contain errors; the linked source text is available for checking them. If Packet.ai's Cloudflare protection rejects the server's request, the app reports it rather than failing silently.

The key is stored in `chat.local.json` outside the served static directory and excluded from version control. One provider and key are saved at a time. Switching providers requires that provider's key. The key is not returned to the browser or written to request logs. Alternatively, set `MALADEVI_CHAT_PROVIDER` (`packet` or `cohere`), `MALADEVI_CHAT_MODEL`, and `PACKET_API_KEY` or `COHERE_API_KEY` in the server environment. AI answers require the running local server, an internet connection, and provider account access/quota. If the provider fails, source results and their graph remain available. No image frames or original video/audio are uploaded by chat; it uses indexed text and catalog metadata.

## Rebuilding and exporting

Stop the running server before rebuilding on Windows. Rebuilding updates generated data only; it does not edit archive files.

```powershell
.\.venv\Scripts\python.exe ingest.py
.\.venv\Scripts\python.exe export_graph.py
.\.venv\Scripts\python.exe server.py --open
```

The importer fingerprints all source files, chunks Markdown/transcripts without dropping nonblank lines, extracts HTML visible text and PDF text by page, imports structured catalogs, checks assertion quotations, and creates `data/knowledge.sqlite`. Blank PDF extraction pages are reported; OCR is not performed. Line numbers on HTML passages refer to extracted text, while Markdown and transcript line numbers refer to the original file.

Portable artifacts:

- `data/graph.json`: full nodes, relationships, evidence identifiers, and provenance.
- `data/nodes.csv` and `data/edges.csv`: generic graph tables. JSON-valued columns preserve metadata and evidence lists. These are not a database-specific bulk-import format.
- `data/coverage.json`: counts, import timestamp, warnings, and methodology.

Edit `entities.json` to extend literal entity aliases. Add reviewed factual relationships in `assertions.json`; every entry must have an exact matching source quote or the build fails. Rebuild and re-export after changes.

## API and implementation

Python's standard-library HTTP server and SQLite serve a dependency-free HTML/CSS/JavaScript frontend. `pypdf` extracts PDF text. The server binds to loopback only. Archive HTML opens in a sandbox; source content is escaped in the application.

| Endpoint | Purpose |
| --- | --- |
| `/api/summary` | Coverage and methodology |
| `/api/search?q=…&kind=…&limit=40&offset=0` | Full-text and type search |
| `/api/node?id=…` | Node, provenance, and relationship counts |
| `/api/related?id=…&relation=…&limit=60&offset=0` | Paginated connections |
| `/api/graph?mode=facts` | Reviewed factual layer |
| `/api/graph?mode=overview` | Bounded evidence overview |
| `/api/graph?focus=…` | Node neighborhood |
| `/api/timeline` | Chronologically ordered events |
| `/api/inventory` | Local source-file hashes |
| `/api/export` | Complete JSON graph download |
| `/api/chat/status` | AI provider configuration status, without the key |
| `POST /api/chat/config` | Save the provider, model and key locally, from the app origin |
| `POST /api/chat` | Packet.ai or Cohere answer using server-loaded archive sources |

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
node --check static/app.js
node --test tests/graph-model.test.cjs
node --test tests/graph-layout.test.cjs
node --test tests/reader.test.cjs
node --test tests/graph-history.test.cjs
node --test tests/archive-client.test.cjs tests/service-worker.test.cjs
node --test tests/archive-retrieval.test.cjs
```

The tests verify every Markdown/transcript nonblank line at the correct source location, PDF-page coverage, exact assertion evidence, catalog counts, transcript/video/timestamp integrity, Hindi and English search, pagination, export referential integrity, HTTP routes, and source-path containment. Browser checks cover graph rendering, media metadata, and evidence inspection.
