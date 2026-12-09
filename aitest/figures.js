// Draws the non-verbal reasoning figures the server describes
// (lib/aptitude/figures.js) for the aptitude test page (/aitest/).
//
//   AptFigures.svg(f)          one figure { k, n, r, f, d, m, x } as an <svg class="fig">
//   AptFigures.promptHtml(fig) the figures above the options: a series (seq),
//                              a 3 x 3 grid (grid), an analogy (pair) or the
//                              figure to reflect (given); '' when there is none
//   AptFigures.css             the styles for those layouts (the page adds them once)
(function () {
    'use strict';
    var CX = 40, CY = 36;

    function poly(points) {
        return points.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    }
    function around(n, radius, start) {
        var pts = [];
        for (var i = 0; i < n; i++) { var a = (start + 360 * i / n) * Math.PI / 180; pts.push([CX + radius * Math.cos(a), CY + radius * Math.sin(a)]); }
        return pts;
    }

    /** One figure: shape k, sides/points n, rotation r, shaded f, dots d, corner marker m, mirrored x. */
    function svg(f) {
        f = f || {};
        var fill = f.f ? 'currentColor' : 'none', sw = 'stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"';
        var turn = 'rotate(' + (Number(f.r) || 0) + ' ' + CX + ' ' + CY + ')' + (f.x ? ' translate(80 0) scale(-1 1)' : '');
        var shape;
        if (f.k === 'poly') {
            // a square stands on a side; other polygons have a corner at the top
            shape = '<polygon points="' + poly(around(f.n || 3, f.n === 4 ? 23 : 21, f.n === 4 ? -135 : -90)) + '" fill="' + fill + '" ' + sw + '/>';
        } else if (f.k === 'star') {
            var n = f.n || 5, outer = around(n, 22, -90), inner = around(n, 9.5, -90 + 180 / n), pts = [];
            for (var i = 0; i < n; i++) { pts.push(outer[i]); pts.push(inner[i]); }
            shape = '<polygon points="' + poly(pts) + '" fill="' + fill + '" ' + sw + '/>';
        } else if (f.k === 'arrow') {
            shape = '<path d="M40 13 L56 32 H46 V58 H34 V32 H24 Z" fill="' + fill + '" ' + sw + ' transform="' + turn + '"/>';
        } else if (f.k === 'L') {
            shape = '<path d="M28 14 H38 V48 H54 V58 H28 Z" fill="' + fill + '" ' + sw + ' transform="' + turn + '"/>';
        } else if (f.k === 'clock') {
            var ticks = '';
            for (var t = 0; t < 12; t++) {
                var a = t * 30 * Math.PI / 180, r1 = t % 3 ? 19 : 17;
                ticks += '<line x1="' + (CX + r1 * Math.sin(a)).toFixed(1) + '" y1="' + (CY - r1 * Math.cos(a)).toFixed(1) + '" x2="' + (CX + 21 * Math.sin(a)).toFixed(1) + '" y2="' + (CY - 21 * Math.cos(a)).toFixed(1) + '" stroke="currentColor" stroke-width="' + (t % 3 ? 1.2 : 2.2) + '"/>';
            }
            shape = '<circle cx="' + CX + '" cy="' + CY + '" r="23" fill="none" stroke="currentColor" stroke-width="2.5"/>' + ticks +
                '<g transform="' + turn + '"><line x1="' + CX + '" y1="' + CY + '" x2="' + CX + '" y2="' + (CY - 17) + '" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
                '<path d="M' + (CX - 4) + ' ' + (CY - 14) + ' L' + CX + ' ' + (CY - 20) + ' L' + (CX + 4) + ' ' + (CY - 14) + ' Z" fill="currentColor"/></g>' +
                '<circle cx="' + CX + '" cy="' + CY + '" r="2.6" fill="currentColor"/>';
        } else if (f.k === 'half') {
            shape = '<circle cx="' + CX + '" cy="' + CY + '" r="22" fill="none" stroke="currentColor" stroke-width="2.5"/>' +
                '<path d="M' + (CX - 22) + ' ' + CY + ' A22 22 0 0 1 ' + (CX + 22) + ' ' + CY + ' Z" fill="currentColor" transform="' + turn + '"/>';
        } else {
            // flag: a pole with a pennant on one side, so a mirror image looks different
            shape = '<g transform="' + turn + '"><rect x="29" y="14" width="4" height="44" rx="1" fill="currentColor"/>' +
                '<path d="M33 15 L54 23 L33 32 Z" fill="' + fill + '" ' + sw + '/></g>';
        }
        var dots = '', d = Math.max(0, Math.min(8, f.d || 0));
        for (var j = 0; j < d; j++) dots += '<circle cx="' + (40 - ((d - 1) * 4) + j * 8) + '" cy="72" r="2.7" fill="currentColor"/>';
        var corners = [[4, 4], [68, 4], [68, 64], [4, 64]];
        var mark = f.m >= 0 && f.m <= 3 ? '<rect x="' + corners[f.m][0] + '" y="' + corners[f.m][1] + '" width="8" height="8" rx="1.5" fill="currentColor"/>' : '';
        return '<svg class="fig" viewBox="0 0 80 80" aria-hidden="true">' + shape + dots + mark + '</svg>';
    }

    function cell(f, extra) { return '<div class="cell' + (extra || '') + '">' + (f ? svg(f) : '?') + '</div>'; }

    /** The figures shown above the options, by layout. */
    function promptHtml(fig) {
        if (!fig) return '';
        if (fig.seq) {
            return '<div class="apt-seq" role="img" aria-label="A series of four figures followed by a missing fifth">' +
                fig.seq.map(function (s) { return cell(s); }).join('') + cell(null, ' q') + '</div>';
        }
        if (fig.grid) {
            return '<div class="apt-fg-grid" role="img" aria-label="A three by three grid of figures, read row by row; the bottom-right figure is missing">' +
                fig.grid.map(function (s) { return cell(s); }).join('') + cell(null, ' q') + '</div>';
        }
        if (fig.pair) {
            return '<div class="apt-fg-pair" role="img" aria-label="The first figure is to the second as the third is to the missing fourth">' +
                cell(fig.pair[0]) + '<span class="op">is to</span>' + cell(fig.pair[1]) + '<span class="op sep">as</span>' +
                cell(fig.pair[2]) + '<span class="op">is to</span>' + cell(null, ' q') + '</div>';
        }
        if (fig.given) {
            var v = fig.line !== 'horizontal';
            return '<figure class="apt-fg-given ' + (v ? 'v' : 'h') + '" role="img" aria-label="' + (v ? 'The given figure with a mirror to its right' : 'The given figure with water below it') + '">' +
                cell(fig.given) + '<span class="line" aria-hidden="true"></span>' +
                '<figcaption>Given figure · ' + (v ? 'mirror to the right' : 'water below') + '</figcaption></figure>';
        }
        return '';
    }

    var css = [
        '.apt-fg-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 92px)); gap: 6px; margin: -4px 0 18px; padding: 8px; width: max-content; max-width: 100%; border: 1px solid var(--g-line-2); border-radius: 12px; background: var(--g-fill-2); }',
        '.apt-fg-grid .cell, .apt-fg-pair .cell, .apt-fg-given .cell { aspect-ratio: 1; border-radius: 10px; border: 1px solid var(--g-line-2); background: var(--g-fill); padding: 8px; display: grid; place-items: center; }',
        '.apt-fg-grid .cell.q, .apt-fg-pair .cell.q { border-style: dashed; color: var(--g-muted); font-size: 26px; font-weight: 700; }',
        '.apt-fg-pair { display: grid; grid-template-columns: minmax(0, 84px) auto minmax(0, 84px) auto minmax(0, 84px) auto minmax(0, 84px); align-items: center; gap: 8px; margin: -4px 0 18px; max-width: 560px; }',
        '.apt-fg-pair .op { font-size: 12.5px; font-weight: 600; color: var(--g-muted); white-space: nowrap; }',
        '.apt-fg-pair .op.sep { padding: 0 6px; color: var(--g-text-2); }',
        '.apt-fg-given { display: grid; justify-items: start; gap: 8px; margin: -4px 0 18px; position: relative; width: max-content; }',
        '.apt-fg-given .cell { width: 108px; }',
        '.apt-fg-given.v { grid-template-columns: 108px 10px; column-gap: 8px; }',
        '.apt-fg-given.v .line { width: 4px; height: 100%; border-radius: 2px; background: repeating-linear-gradient(180deg, var(--acc) 0 6px, transparent 6px 10px); }',
        '.apt-fg-given.h .line { width: 108px; height: 4px; border-radius: 2px; background: repeating-linear-gradient(90deg, var(--acc) 0 6px, transparent 6px 10px); }',
        '.apt-fg-given figcaption { grid-column: 1 / -1; font-size: 12px; font-weight: 600; color: var(--g-muted); }',
        '@media (max-width: 640px) { .apt-fg-pair { grid-template-columns: repeat(4, minmax(0, 1fr)); } .apt-fg-pair .op { display: none; } .apt-fg-grid { grid-template-columns: repeat(3, minmax(0, 76px)); } }',
    ].join('\n');

    window.AptFigures = { svg: svg, promptHtml: promptHtml, css: css };
})();
