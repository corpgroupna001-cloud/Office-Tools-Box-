/* ============================================================================
   WorkSuite — Motion layer (Halo)

   Loaded by ui/shell.js on every workspace page, after ui/vendor/motion.js
   (Motion, formerly Framer Motion: its vanilla build, window.Motion). It adds
   movement on top of ui/canvas.css and never changes what a page means:

     - the work area rises in when a page opens; the menu staggers in once
       per browser session
     - the active menu highlight is one pill that springs from the item you
       clicked on the last page to the one this page opened (a shared element
       across page loads); a second, fainter highlight follows the pointer
     - the active section tab is a chip that glides the same way
     - a soft light follows the pointer over cards; launcher tiles tilt
     - KPI numbers count up to their value when it arrives
     - cards further down the page rise in as they scroll into view
     - menus, popovers, the notification panel and dialogs spring in from
       where they open; toasts spring up
     - buttons and tiles give a small spring when pressed
     - light/dark opens as a circle from the toggle (view transitions)

   Nothing here runs when the person asks for reduced motion (the shell does
   not load it at all then), and every transform it leaves behind is cleared
   when its animation ends, so no element keeps a transform that would trap
   fixed-position children. Under automation (navigator.webdriver) the parts
   that hold content back or rewrite numbers stand down, so screenshots and
   tests always see the final page.

   window.WSFx = { animate, stagger, spring, ease, reduced } for pages that
   want the same motion vocabulary (the AI assessment uses it).
   ============================================================================ */
(function () {
    'use strict';
    var body = document.body;
    function reveal() { body.classList.remove('ws-fx-enter'); }
    var M = window.Motion;
    if (window.WSFx || !M || typeof M.animate !== 'function' || !body) { reveal(); return; }
    var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { reveal(); window.WSFx = { reduced: true }; return; }

    var animate = M.animate, stagger = M.stagger, inView = M.inView;
    var automated = !!navigator.webdriver;
    var EASE = [0.22, 1, 0.36, 1];
    var SPRING = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 };
    var GLIDE = { type: 'spring', stiffness: 380, damping: 34, mass: 1 };
    var SOFT = { type: 'spring', bounce: 0.18, visualDuration: 0.38 };
    var PRESS = { type: 'spring', stiffness: 700, damping: 30 };
    var POP = { type: 'spring', bounce: 0.12, visualDuration: 0.26 };

    window.WSFx = { animate: animate, stagger: stagger, spring: SPRING, ease: EASE, reduced: false };
    body.classList.add('ws-fx');

    var slice = function (x) { return Array.prototype.slice.call(x || []); };

    /** Run an animation, then drop the inline styles it leaves behind. */
    function play(el, keyframes, options, clear) {
        try {
            var a = animate(el, keyframes, options);
            var els = el && el.nodeType === 1 ? [el] : slice(el);
            if (clear && a && a.finished) a.finished.then(function () {
                els.forEach(function (x) { clear.forEach(function (p) { x.style[p] = ''; }); });
            }, function () {});
            return a;
        } catch (e) { return null; }
    }

    /** A handoff between two page loads, kept a few seconds at most. */
    function remember(key, value) {
        try { value.at = Date.now(); value.path = location.pathname; sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    }
    function recall(key) {
        try {
            var v = JSON.parse(sessionStorage.getItem(key) || 'null');
            sessionStorage.removeItem(key);
            return v && Date.now() - v.at < 4000 ? v : null;
        } catch (e) { return null; }
    }
    function visible(el) { return !!(el && el.offsetParent !== null && el.getClientRects().length); }
    /** Where el sits inside a positioned, possibly scrolling, container. */
    function within(el, box) {
        // Layout offsets when the box is the offset parent: unaffected by the
        // transforms other effects put on the item (stagger, press).
        if (el.offsetParent === box) return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
        var b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
        return { x: r.left - b.left - box.clientLeft + box.scrollLeft, y: r.top - b.top - box.clientTop + box.scrollTop, w: r.width, h: r.height };
    }

    /* ---------------------------------------------------------- page enter */
    var page = document.getElementById('ws-page');
    if (page && body.classList.contains('ws-fx-enter')) {
        play(page, { opacity: [0, 1], y: [14, 0] }, { opacity: { duration: 0.35, ease: EASE }, y: SOFT }, ['opacity', 'transform']);
    }
    reveal();

    var top = document.querySelector('.ws-top');
    if (top) play(top, { opacity: [0, 1] }, { duration: 0.3, ease: EASE }, ['opacity']);

    // The menu staggers in once per session; after that, pages open quietly.
    var side = document.getElementById('ws-side');
    var seen;
    try { seen = sessionStorage.getItem('ws-fx-menu') === '1'; sessionStorage.setItem('ws-fx-menu', '1'); } catch (e) { seen = true; }
    if (side && !seen) {
        var items = slice(side.querySelectorAll('.ws-side-item:not([hidden]), .ws-side-link:not([hidden])')).slice(0, 24);
        if (items.length) play(items, { opacity: [0, 1], x: [-10, 0] }, { duration: 0.4, ease: EASE, delay: stagger(0.022, { startDelay: 0.06 }) }, ['opacity', 'transform']);
        var rail = document.querySelector('.ws-rail');
        if (rail) play(slice(rail.children), { opacity: [0, 1], scale: [0.85, 1] }, { duration: 0.35, ease: EASE, delay: stagger(0.04, { startDelay: 0.15 }) }, ['opacity', 'transform']);
    }

    /* ------------------------------------------------ shared highlight pills */
    // One element marks the active item. Clicking an item remembers where the
    // pill was; the next page starts it there and springs it to its new home.
    function pill(container, opts) {
        var el = document.createElement('span');
        el.className = opts.cls;
        el.setAttribute('aria-hidden', 'true');
        container.insertBefore(el, container.firstChild);
        var shown = false, last = '';

        function target() {
            var list = container.querySelectorAll(opts.active);
            for (var i = 0; i < list.length; i++) if (visible(list[i])) return list[i];
            return null;
        }
        function place(from) {
            var t = target();
            if (!t) { el.style.opacity = '0'; if (container.classList.contains(opts.has)) container.classList.remove(opts.has); shown = false; last = ''; return; }
            var p = within(t, container);
            var key = Math.round(p.x) + ',' + Math.round(p.y) + ',' + Math.round(p.w) + ',' + Math.round(p.h);
            if (!from && key === last) return;
            last = key;
            el.style.opacity = '1';
            el.style.height = p.h + 'px';
            if (opts.axis === 'y') { el.style.width = p.w + 'px'; el.style.left = p.x + 'px'; }
            else { el.style.top = p.y + 'px'; }
            if (!container.classList.contains(opts.has)) container.classList.add(opts.has);
            if (from && Math.abs((opts.axis === 'y' ? from.y : from.x) - (opts.axis === 'y' ? p.y : p.x)) > 2) {
                if (opts.axis === 'y') {
                    animate(el, { y: [from.y, p.y], height: [from.h + 'px', p.h + 'px'] }, GLIDE);
                } else {
                    animate(el, { x: [from.x, p.x], width: [from.w + 'px', p.w + 'px'] }, GLIDE);
                }
            } else {
                if (opts.axis === 'y') animate(el, { y: p.y }, { duration: 0 });
                else { animate(el, { x: p.x }, { duration: 0 }); el.style.width = p.w + 'px'; }
                if (!shown && !from) play(el, { opacity: [0, 1] }, { duration: 0.2 });
            }
            shown = true;
        }
        container.addEventListener('click', function (e) {
            var it = e.target.closest(opts.item);
            if (!it || !container.contains(it) || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
            var t = target();
            if (t && t !== it) { var p = within(t, container); remember(opts.key, p); }
        });
        var queued = false;
        function later() {
            if (queued) return; queued = true;
            requestAnimationFrame(function () { queued = false; place(null); });
        }
        if (window.ResizeObserver) new ResizeObserver(later).observe(container);
        new MutationObserver(later).observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
        window.addEventListener('resize', later);
        return { place: place, later: later };
    }

    var nav = document.getElementById('ws-side-nav');
    var shell = document.querySelector('.ws-shell');
    if (nav && side) {
        var sidePill = pill(nav, { cls: 'ws-side-pill', has: 'ws-has-pill', active: '.ws-side-item.active', item: '.ws-side-item', key: 'ws-fx-pill', axis: 'y' });
        var fromSide = recall('ws-fx-pill');
        requestAnimationFrame(function () { sidePill.place(fromSide); });
        if (shell) new MutationObserver(sidePill.later).observe(shell, { attributes: true, attributeFilter: ['class'] });
    }
    var tabs = document.querySelector('.ws-tabs');
    if (tabs) {
        var tabInk = pill(tabs, { cls: 'ws-tabs-ink', has: 'ws-has-ink', active: 'a.active', item: 'a', key: 'ws-fx-tab', axis: 'x' });
        var fromTab = recall('ws-fx-tab');
        requestAnimationFrame(function () { tabInk.place(fromTab); });
    }

    /* ------------------------------------------------------- menu highlight */
    if (nav && side) {
        var glide = document.createElement('span');
        glide.className = 'ws-side-glide';
        glide.setAttribute('aria-hidden', 'true');
        nav.insertBefore(glide, nav.firstChild);
        var current = null, glideOn = false;
        nav.addEventListener('pointerover', function (e) {
            if (e.pointerType === 'touch') return;
            var it = e.target.closest('.ws-side-item, .ws-side-link, .ws-side-more');
            if (!it || !nav.contains(it) || it === current) return;
            if (side.classList.contains('editing') || (shell && shell.classList.contains('collapsed') && !shell.classList.contains('menu-open'))) return;
            current = it;
            var p = within(it, nav);
            glide.style.height = p.h + 'px';
            glide.style.left = p.x + 'px';
            glide.style.width = p.w + 'px';
            glide.style.right = 'auto';
            if (!glideOn) {
                glideOn = true;
                animate(glide, { y: p.y }, { duration: 0 });
                animate(glide, { opacity: 1 }, { duration: 0.14 });
            } else {
                animate(glide, { y: p.y, opacity: 1 }, SPRING);
            }
        });
        nav.addEventListener('pointerleave', function () {
            current = null; glideOn = false;
            animate(glide, { opacity: 0 }, { duration: 0.18 });
        });
    }

    /* ------------------------------------------------- rise in, on scroll */
    var RISE = '#ws-page :is(.ws-tool, .ws-kpi, .crm-kpi, .ws-stat, .ws-card, .b24-tile, .emp-pcard, .kb-card, .ws-launcher > a, [data-fx="rise"])';
    function riseIn() {
        var vh = window.innerHeight;
        var all = slice(document.querySelectorAll(RISE)).filter(function (el) {
            // Only the outermost: a card inside a card moves with its parent.
            var up = el.parentElement && el.parentElement.closest(RISE.replace(/^#ws-page /, ''));
            return !(up && page && page.contains(up)) && el.getBoundingClientRect().height;
        });
        var now = [], later = [];
        all.forEach(function (el) { var r = el.getBoundingClientRect(); (r.top < vh && r.bottom > 0 ? now : later).push(el); });
        now = now.slice(0, 20);
        if (now.length) play(now, { opacity: [0, 1], y: [16, 0] }, { opacity: { duration: 0.4, ease: EASE }, y: SOFT, delay: stagger(0.04, { startDelay: 0.08 }) }, ['opacity', 'transform']);
        // Further down: held back until they scroll into view. Not under
        // automation, where a full-page screenshot must show everything.
        if (automated || typeof inView !== 'function') return;
        later.slice(0, 60).forEach(function (el) {
            el.style.opacity = '0';
            el.setAttribute('data-fx-hold', '');
            inView(el, function () {
                el.removeAttribute('data-fx-hold');
                play(el, { opacity: [0, 1], y: [22, 0] }, { opacity: { duration: 0.45, ease: EASE }, y: SOFT }, ['opacity', 'transform']);
            }, { margin: '0px 0px -6% 0px' });
        });
    }
    if (document.readyState === 'complete') requestAnimationFrame(riseIn);
    else window.addEventListener('load', function () { requestAnimationFrame(riseIn); }, { once: true });
    window.addEventListener('beforeprint', function () {
        slice(document.querySelectorAll('[data-fx-hold]')).forEach(function (el) { el.removeAttribute('data-fx-hold'); el.style.opacity = ''; });
    });

    /* ----------------------------------------------------------- spotlight */
    var SPOT = '.ws-card, .ws-kpi, .crm-kpi, .ws-stat, .ws-tool, .b24-tile, .emp-pcard, .kb-card, .dv-card, .sec-card, .ws-theme-card, .ws-panel';
    var lit = null, spotX = 0, spotY = 0, spotQueued = false;
    function paintSpot() {
        spotQueued = false;
        if (!lit) return;
        var r = lit.getBoundingClientRect();
        lit.style.setProperty('--mx', (spotX - r.left) + 'px');
        lit.style.setProperty('--my', (spotY - r.top) + 'px');
    }
    function unlight() { if (lit) { lit.classList.remove('ws-lit'); lit.style.removeProperty('--mx'); lit.style.removeProperty('--my'); lit = null; } }
    document.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var card = e.target.closest && e.target.closest(SPOT);
        if (card !== lit) { unlight(); if (card) { lit = card; card.classList.add('ws-lit'); } }
        if (!lit) return;
        spotX = e.clientX; spotY = e.clientY;
        if (!spotQueued) { spotQueued = true; requestAnimationFrame(paintSpot); }
    }, { passive: true });
    document.addEventListener('pointerleave', unlight);

    /* ---------------------------------------------------------------- tilt */
    // Launcher tiles lean a few degrees toward the pointer. The tile's own CSS
    // transition carries the movement, so letting go leaves no transform behind.
    var TILT = '.ws-tool, [data-fx="tilt"]';
    var tilted = null, tiltX = 0, tiltY = 0, tiltQueued = false;
    function untilt() {
        if (!tilted) return;
        tilted.style.transform = '';
        tilted = null;
    }
    function paintTilt() {
        tiltQueued = false;
        if (!tilted) return;
        var r = tilted.getBoundingClientRect();
        var px = (tiltX - r.left) / r.width - 0.5, py = (tiltY - r.top) / r.height - 0.5;
        tilted.style.transform = 'perspective(900px) translateY(-3px) rotateX(' + (-py * 7).toFixed(2) + 'deg) rotateY(' + (px * 7).toFixed(2) + 'deg)';
    }
    document.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        var el = e.target.closest && e.target.closest(TILT);
        if (el !== tilted) untilt();
        if (!el) return;
        tilted = el; tiltX = e.clientX; tiltY = e.clientY;
        if (!tiltQueued) { tiltQueued = true; requestAnimationFrame(paintTilt); }
    }, { passive: true });
    document.addEventListener('pointerleave', untilt);

    /* ------------------------------------------------------------ count up */
    // A KPI's number counts up when it arrives. The text ends exactly as the
    // page wrote it; only whole numbers in a lone text node are touched.
    var COUNT = '.ws-kpi .val, .crm-kpi .val, .ws-stat .val, [data-fx="count"]';
    var NUM = /^(\D*?)(\d{1,3}(?:,\d{2,3})*|\d+)(\D*)$/;
    function countUp(el) {
        if (el.__wsCounting) return;
        var node = el.firstChild;
        if (!node || node.nodeType !== 3) return;
        var text = node.nodeValue, m = NUM.exec(text.trim());
        if (!m || text === el.__wsFinal) return;
        var to = Number(m[2].replace(/,/g, ''));
        var from = typeof el.__wsLast === 'number' ? el.__wsLast : 0;
        el.__wsLast = to;
        if (!isFinite(to) || to < 3 || to > 1e9 || from === to) return;
        var indian = /\d,\d\d,\d{3}/.test(m[2]), grouped = m[2].indexOf(',') >= 0;
        var fmt = function (n) { return grouped ? n.toLocaleString(indian ? 'en-IN' : 'en-US') : String(n); };
        var lead = text.slice(0, text.indexOf(m[1] + m[2])), trail = text.slice(text.indexOf(m[2]) + m[2].length);
        el.__wsCounting = true;
        el.__wsFinal = text;
        animate(from, to, {
            duration: Math.min(1.1, 0.5 + Math.log10(to) * 0.12), ease: EASE,
            onUpdate: function (v) { if (node.parentNode === el) node.nodeValue = lead + m[1] + fmt(Math.round(v)) + trail; },
            onComplete: function () { if (node.parentNode === el) node.nodeValue = text; el.__wsCounting = false; },
        });
    }
    if (!automated && page) {
        slice(page.querySelectorAll(COUNT)).forEach(countUp);
        new MutationObserver(function (records) {
            for (var i = 0; i < records.length; i++) {
                var t = records[i].target;
                var el = (t.nodeType === 1 ? t : t.parentElement);
                el = el && el.closest(COUNT);
                if (el && !el.__wsCounting) countUp(el);
            }
        }).observe(page, { subtree: true, childList: true, characterData: true });
    }

    /* ------------------------------------------------- popups, toasts, dialogs */
    var POPUPS = '.ws-menu, .ws-notif, .ws-pop, .b24-pop, .b24-filterpop, .mx-menu, .ws-help-pop';
    function popIn(el) {
        if (el.__wsFxAt && Date.now() - el.__wsFxAt < 250) return;
        el.__wsFxAt = Date.now();
        if (el.classList.contains('ws-notif')) {
            play(el, { opacity: [0, 1], x: [28, 0] }, { opacity: { duration: 0.2 }, x: SOFT }, ['opacity', 'transform']);
        } else {
            play(el, { opacity: [0, 1], y: [-8, 0], scale: [0.96, 1] }, { opacity: { duration: 0.16 }, y: POP, scale: POP }, ['opacity', 'transform']);
        }
    }
    function dialogIn(backdrop) {
        play(backdrop, { opacity: [0, 1] }, { duration: 0.2 }, ['opacity']);
        var panel = backdrop.querySelector('.ws-lite, [role="dialog"], .ws-modal, [data-ws="panel"]');
        if (panel) play(panel, { opacity: [0, 1], y: [18, 0], scale: [0.96, 1] }, { opacity: { duration: 0.2 }, y: SOFT, scale: SOFT }, ['opacity', 'transform']);
    }
    function toastIn(el) {
        play(el, { opacity: [0, 1], y: [18, 0], scale: [0.94, 1] }, { opacity: { duration: 0.18 }, y: SOFT, scale: SOFT }, ['opacity', 'transform']);
    }
    var observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
            var m = records[i];
            if (m.type === 'attributes') {
                var t = m.target;
                if (t.nodeType === 1 && !t.hidden && m.oldValue !== null && t.matches(POPUPS)) popIn(t);
                continue;
            }
            for (var j = 0; j < m.addedNodes.length; j++) {
                var n = m.addedNodes[j];
                if (n.nodeType !== 1) continue;
                if (n.matches('.ws-lite-backdrop, .ws-modal-backdrop')) dialogIn(n);
                else if (n.matches('.ws-toast') || (n.parentElement && n.parentElement.id === 'ws-toast-host')) toastIn(n);
                else if (n.matches(POPUPS) && !n.hidden) popIn(n);
            }
        }
    });
    observer.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });

    /* --------------------------------------------------------------- press */
    var PRESSABLE = '.ws-btn, .b24-btn-create, .b24-btn-glass, [data-ws="primary"], .ws-top-btn, .ws-userbtn, .lv-btn, .ws-rail .rb, [data-fx="press"]';
    function release(el) {
        if (!el || !el.__wsPressed) return;
        el.__wsPressed = false;
        play(el, { scale: 1 }, PRESS, ['transform']);
    }
    document.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        var el = e.target.closest(PRESSABLE);
        if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
        el.__wsPressed = true;
        play(el, { scale: 0.96 }, PRESS);
        var up = function () { release(el); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); };
        document.addEventListener('pointerup', up, true);
        document.addEventListener('pointercancel', up, true);
    }, true);

    /* ---------------------------------------------------------- theme switch */
    // The new theme opens as a circle from the toggle. theme.js owns the
    // switch; this only wraps it in a view transition where there is one.
    if (typeof document.startViewTransition === 'function' && !automated) {
        document.addEventListener('click', function (e) {
            var btn = e.target.closest && e.target.closest('[data-ws-theme], .ws-theme-toggle');
            if (!btn || !window.WSTheme || e.detail === 0 && !e.clientX) return;
            e.stopPropagation();
            var r = btn.getBoundingClientRect();
            var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            var radius = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
            var vt = document.startViewTransition(function () { window.WSTheme.toggle(); });
            vt.ready.then(function () {
                document.documentElement.animate(
                    { clipPath: ['circle(0px at ' + cx + 'px ' + cy + 'px)', 'circle(' + radius + 'px at ' + cx + 'px ' + cy + 'px)'] },
                    { duration: 520, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::view-transition-new(root)' }
                );
            }, function () {});
        }, true);
    }

    document.dispatchEvent(new CustomEvent('ws-fx-ready'));
})();
