/* Small safe Markdown reader for local research text. Raw HTML is always escaped. */
(function (root) {
  'use strict';
  const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  function inline(value) {
    const tokens = [];
    const hold = html => '\u0000' + (tokens.push(html) - 1) + '\u0000';
    let text = String(value ?? '').replace(/\u0000/g, '');
    text = text.replace(/`([^`\n]+)`/g, (_, code) => hold('<code>' + escape(code) + '</code>'));
    text = text.replace(/!?\[([^\]\n]+)\]\(([^\s)]+)(?:\s+"[^"\n]*")?\)/g, (whole, label, destination) => {
      let safe = '';
      try { const url = new URL(destination); if (['http:', 'https:'].includes(url.protocol)) safe = url.href; } catch {}
      const visible = inline(label);
      if (!safe) return hold(visible + ' <span class="reader-link-note">(' + escape(destination) + ')</span>');
      return hold('<a href="' + escape(safe) + '" target="_blank" rel="noopener noreferrer">' + (whole.startsWith('!') ? 'Image: ' : '') + visible + '</a>');
    });
    text = escape(text);
    text = text.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>').replace(/__([^\n]+?)__/g, '<strong>$1</strong>');
    text = text.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s.,;:)])/g, '$1<em>$2</em>');
    text = text.replace(/~~([^\n]+?)~~/g, '<del>$1</del>');
    return text.replace(/\u0000(\d+)\u0000/g, (_, index) => tokens[Number(index)]);
  }
  const cells = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'));
  const divider = line => line.includes('|') && cells(line).every(cell => /^:?-{3,}:?$/.test(cell));
  const listItem = line => /^(\s*)([-+*]|\d+[.)])\s+(.+)$/.exec(line);
  function render(value) {
    const lines = String(value ?? '').replace(/\r\n?/g, '\n').split('\n');
    let html = '', i = 0;
    const special = index => /^(#{1,6})\s|^\s*>|^\s*```|^\s*~~~|^\s*([-*_])(?:\s*\1){2,}\s*$/.test(lines[index] || '') || listItem(lines[index] || '') || divider(lines[index + 1] || '');
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if (/^\s*(```|~~~)/.test(line)) {
        const marker = line.trim().slice(0, 3), code = [];
        i++; while (i < lines.length && !lines[i].trim().startsWith(marker)) code.push(lines[i++]);
        i++; html += '<pre><code>' + escape(code.join('\n')) + '</code></pre>'; continue;
      }
      const heading = /^(#{1,6})\s+(.+?)(?:\s+#+)?$/.exec(line);
      if (heading) { const level = Math.min(heading[1].length + 2, 6); html += `<h${level}>${inline(heading[2])}</h${level}>`; i++; continue; }
      if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { html += '<hr>'; i++; continue; }
      if (/^\s*>/.test(line)) {
        const quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*> ?/, ''));
        html += '<blockquote>' + render(quote.join('\n')) + '</blockquote>'; continue;
      }
      if (line.includes('|') && divider(lines[i + 1] || '')) {
        const headers = cells(line), rows = [];
        i += 2;
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
        html += '<div class="reader-table-scroll" tabindex="0" aria-label="Source table"><table><thead><tr>' + headers.map(cell => '<th scope="col">' + inline(cell) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + inline(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(line)) {
        const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
        html += '<div class="reader-table-scroll" tabindex="0" aria-label="Source table excerpt"><table><caption>Source table excerpt</caption><tbody>' + rows.map(row => '<tr>' + row.map(cell => '<td>' + inline(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
        continue;
      }
      const first = listItem(line);
      if (first) {
        const ordered = /^\d/.test(first[2]), tag = ordered ? 'ol' : 'ul', base = first[1].length;
        html += '<' + tag + '>';
        while (i < lines.length) {
          const item = listItem(lines[i]);
          if (!item || item[1].length !== base || /^\d/.test(item[2]) !== ordered) break;
          const body = [item[3]]; i++;
          while (i < lines.length && lines[i].trim() && /^\s+/.test(lines[i]) && (!listItem(lines[i]) || listItem(lines[i])[1].length > base)) body.push(lines[i++].slice(Math.min(base + 2, lines[i - 1].length)));
          html += '<li>' + render(body.join('\n')) + '</li>';
        }
        html += '</' + tag + '>'; continue;
      }
      const paragraph = [line]; i++;
      while (i < lines.length && lines[i].trim() && !special(i)) paragraph.push(lines[i++]);
      html += '<p>' + paragraph.map(part => inline(part.trim())).join('<br>') + '</p>';
    }
    return html;
  }
  root.SourceReader = { inline, render, escape };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.SourceReader;
})(globalThis);
