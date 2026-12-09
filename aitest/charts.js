// Draws the tables and charts the aptitude questions carry (lib/aptitude/core.js,
// DATA): a table, or an inline SVG bar, line or pie chart. Every value is
// printed on the chart (a test must let people read exact figures), and a
// visually hidden table repeats the values for screen readers.
//
//   AptCharts.html(data) -> HTML string
//   AptCharts.css        -> the few styles the charts need (the page injects it)
(function () {
    'use strict';
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
    var fmt = function (n) { var x = Number(n); return isFinite(x) ? x.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : esc(n); };
    // Series 1 follows the page accent; the rest are fixed, distinct and readable on light and dark.
    var SERIES = ['var(--acc, #2563eb)', '#d97706', '#059669'];
    var SLICES = ['#2563eb', '#d97706', '#059669', '#db2777', '#7c3aed', '#0891b2'];
    var W = 540;

    function caption(d) { return d.caption ? '<p class="apt-data-cap">' + esc(d.caption) + '</p>' : ''; }

    function table(d) {
        return caption(d) + '<table class="apt-data" aria-label="' + esc(d.caption) + '"><thead><tr>' + d.cols.map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
            d.rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return i ? '<td>' + esc(c) + '</td>' : '<th scope="row">' + esc(c) + '</th>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
    }

    /** The same values as a hidden table, for screen readers. */
    function srTable(d) {
        var head = '<tr><th scope="col"></th>' + d.series.map(function (s) { return '<th scope="col">' + esc(s.name) + '</th>'; }).join('') + '</tr>';
        var body = d.labels.map(function (l, i) { return '<tr><th scope="row">' + esc(l) + '</th>' + d.series.map(function (s) { return '<td>' + fmt(s.values[i]) + '</td>'; }).join('') + '</tr>'; }).join('');
        return '<table class="apt-sr"><caption>' + esc(d.caption) + '</caption><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
    }

    function legend(series, colours) {
        if (series.length < 2) return '';
        return '<div class="apt-ch-leg" aria-hidden="true">' + series.map(function (s, i) { return '<span><i class="apt-ch-sw" style="background:' + colours[i % colours.length] + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div>';
    }

    /** A round axis maximum and step, so gridlines fall on friendly numbers. */
    function scale(max) {
        if (!(max > 0)) return { max: 1, step: 1 };
        var raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
        var step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
        return { max: Math.ceil(max * 1.08 / step) * step, step: step };
    }

    /** Axis label text, split over two lines when long. */
    function tick(x, y, text) {
        var t = String(text), words = t.split(' ');
        if (t.length <= 12 || words.length < 2) return '<text class="apt-ch-axis" x="' + x + '" y="' + y + '" text-anchor="middle">' + esc(t) + '</text>';
        var half = Math.ceil(words.length / 2);
        return '<text class="apt-ch-axis" x="' + x + '" y="' + y + '" text-anchor="middle"><tspan x="' + x + '">' + esc(words.slice(0, half).join(' ')) + '</tspan><tspan x="' + x + '" dy="13">' + esc(words.slice(half).join(' ')) + '</tspan></text>';
    }

    function frame(d, H, L, T, B, sc) {
        var out = '', plotH = H - T - B;
        for (var v = 0; v <= sc.max + 1e-9; v += sc.step) {
            var y = T + plotH - (v / sc.max) * plotH;
            out += '<line class="apt-ch-grid" x1="' + L + '" x2="' + (W - 10) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>' +
                '<text class="apt-ch-axis" x="' + (L - 6) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end">' + fmt(v) + '</text>';
        }
        if (d.unit) out += '<text class="apt-ch-axis" x="' + L + '" y="12">' + esc(d.unit) + '</text>';
        return out;
    }

    function bar(d) {
        var H = 280, L = 48, T = 22, B = 44, plotH = H - T - B, plotW = W - 10 - L;
        var all = []; d.series.forEach(function (s) { all = all.concat(s.values); });
        var sc = scale(Math.max.apply(null, all));
        var gw = plotW / d.labels.length, n = d.series.length, bw = Math.min(42, (gw * 0.72) / n);
        var svg = frame(d, H, L, T, B, sc);
        d.labels.forEach(function (lab, i) {
            var gx = L + i * gw + (gw - bw * n) / 2;
            d.series.forEach(function (s, k) {
                var v = Number(s.values[i]), h = (v / sc.max) * plotH, x = gx + k * bw, y = T + plotH - h;
                svg += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (bw - 3).toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" rx="2" style="fill:' + SERIES[k % SERIES.length] + '"/>' +
                    '<text class="apt-ch-val" x="' + (x + (bw - 3) / 2).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle">' + fmt(v) + '</text>';
            });
            svg += tick((L + i * gw + gw / 2).toFixed(1), H - B + 16, lab);
        });
        svg += '<line class="apt-ch-base" x1="' + L + '" x2="' + (W - 10) + '" y1="' + (T + plotH) + '" y2="' + (T + plotH) + '"/>';
        return wrap(d, H, svg, legend(d.series, SERIES) + srTable(d), 'Bar chart');
    }

    function line(d) {
        var H = 280, L = 48, T = 22, B = 36, plotH = H - T - B, plotW = W - 10 - L;
        var all = []; d.series.forEach(function (s) { all = all.concat(s.values); });
        var sc = scale(Math.max.apply(null, all));
        var step = plotW / d.labels.length, X = function (i) { return L + step * i + step / 2; }, Y = function (v) { return T + plotH - (v / sc.max) * plotH; };
        var svg = frame(d, H, L, T, B, sc);
        d.labels.forEach(function (lab, i) { svg += tick(X(i).toFixed(1), H - B + 16, lab); });
        d.series.forEach(function (s, k) {
            var col = SERIES[k % SERIES.length];
            svg += '<polyline fill="none" stroke-width="2.5" stroke-linejoin="round" style="stroke:' + col + '" points="' + s.values.map(function (v, i) { return X(i).toFixed(1) + ',' + Y(v).toFixed(1); }).join(' ') + '"/>';
            s.values.forEach(function (v, i) {
                // With two series, the higher point's label goes above and the lower one's below, so they do not collide.
                var other = d.series.length > 1 ? Number(d.series[1 - k].values[i]) : -Infinity, below = d.series.length > 1 && Number(v) < other;
                svg += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="3.5" style="fill:' + col + '"/>' +
                    '<text class="apt-ch-val" x="' + X(i).toFixed(1) + '" y="' + (Y(v) + (below ? 16 : -8)).toFixed(1) + '" text-anchor="middle">' + fmt(v) + '</text>';
            });
        });
        return wrap(d, H, svg, legend(d.series, SERIES) + srTable(d), 'Line chart');
    }

    function pie(d) {
        var H = 260, cx = 130, cy = 130, R = 100, a0 = -Math.PI / 2, svg = '';
        d.slices.forEach(function (s, i) {
            var a1 = a0 + (Number(s.pct) / 100) * 2 * Math.PI, mid = (a0 + a1) / 2, col = SLICES[i % SLICES.length];
            var large = a1 - a0 > Math.PI ? 1 : 0;
            var p = function (a, r) { return (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1); };
            svg += Number(s.pct) >= 100 ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" style="fill:' + col + '"/>'
                : '<path d="M' + cx + ',' + cy + ' L' + p(a0, R) + ' A' + R + ',' + R + ' 0 ' + large + ' 1 ' + p(a1, R) + ' Z" style="fill:' + col + '" stroke="var(--g-fill, #fff)" stroke-width="1.5"/>';
            svg += '<text class="apt-ch-val" x="' + (cx + (R + 16) * Math.cos(mid)).toFixed(1) + '" y="' + (cy + (R + 16) * Math.sin(mid) + 4).toFixed(1) + '" text-anchor="middle">' + fmt(s.pct) + '%</text>';
            a0 = a1;
        });
        var lx = 280;
        d.slices.forEach(function (s, i) {
            var y = 50 + i * 30;
            svg += '<rect x="' + lx + '" y="' + (y - 10) + '" width="12" height="12" rx="2" style="fill:' + SLICES[i % SLICES.length] + '"/>' +
                '<text x="' + (lx + 20) + '" y="' + y + '" fill="currentColor" font-size="13">' + esc(s.label) + '</text>' +
                '<text class="apt-ch-val" x="' + (W - 14) + '" y="' + y + '" text-anchor="end" font-size="13">' + fmt(s.pct) + '%</text>';
        });
        var sr = '<table class="apt-sr"><caption>' + esc(d.caption) + '</caption><thead><tr><th scope="col">Share</th><th scope="col">Percent</th></tr></thead><tbody>' +
            d.slices.map(function (s) { return '<tr><th scope="row">' + esc(s.label) + '</th><td>' + fmt(s.pct) + '%</td></tr>'; }).join('') + '</tbody></table>';
        return wrap(d, H, svg, sr, 'Pie chart');
    }

    function wrap(d, H, svg, after, kind) {
        return '<figure class="apt-ch">' + caption(d) + '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(kind + ': ' + (d.caption || '')) + '">' + svg + '</svg>' + after + '</figure>';
    }

    function html(d) {
        if (!d) return '';
        if (d.kind === 'bar' && d.labels && d.series) return bar(d);
        if (d.kind === 'line' && d.labels && d.series) return line(d);
        if (d.kind === 'pie' && d.slices) return pie(d);
        if (d.cols && d.rows) return table(d);
        return '';
    }

    var css = '.apt-ch{max-width:540px;margin:0 0 18px}' +
        '.apt-ch svg{width:100%;height:auto;display:block;color:var(--g-text,#111);overflow:visible}' +
        '.apt-ch .apt-ch-grid{stroke:var(--g-line,#e5e7eb);stroke-width:1}' +
        '.apt-ch .apt-ch-base{stroke:var(--g-line-2,#d1d5db);stroke-width:1.2}' +
        '.apt-ch .apt-ch-axis{fill:var(--g-muted,#6b7280);font-size:11px}' +
        '.apt-ch .apt-ch-val{fill:currentColor;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums}' +
        '.apt-ch-leg{display:flex;flex-wrap:wrap;gap:6px 16px;margin:6px 0 0 48px;font-size:12.5px;color:var(--g-text-2,#374151)}' +
        '.apt-ch-sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}' +
        '.apt-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}';

    window.AptCharts = { html: html, css: css };
})();
