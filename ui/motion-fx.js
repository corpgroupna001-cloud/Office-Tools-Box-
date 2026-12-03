/* ============================================================================
   WorkSuite — Motion layer

   Loaded by ui/shell.js on every workspace page, after ui/vendor/motion.js
   (Motion, formerly Framer Motion: its vanilla build, window.Motion). It adds
   movement on top of ui/canvas.css and never changes what is on the page:

     - the work area eases in when a page opens; the menu staggers in once
       per browser session
     - one highlight glides between menu items under the pointer
     - menus, popovers, the notification panel and dialogs scale in from
       where they open; toasts spring up
     - buttons and tiles give a small spring when pressed
     - tiles, cards and KPIs on screen when the page opens rise in, staggered

   Nothing here runs when the person asks for reduced motion (the shell does
   not load it at all then), and every transform it leaves behind is cleared
   when its animation ends, so no element keeps a transform that would trap
   fixed-position children.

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

    var animate = M.animate, stagger = M.stagger;
    var EASE = [0.2, 0.8, 0.2, 1];
    var SPRING = { type: 'spring', stiffness: 460, damping: 38, mass: 0.9 };
    var PRESS = { type: 'spring', stiffness: 700, damping: 32 };
    var POP = { duration: 0.2, ease: EASE };

    window.WSFx = { animate: animate, stagger: stagger, spring: SPRING, ease: EASE, reduced: false };
    body.classList.add('ws-fx');

    /** Run an animation, then drop the inline styles it leaves behind. */
    function play(el, keyframes, options, clear) {
        try {
            var a = animate(el, keyframes, options);
            var els = el && el.nodeType === 1 ? [el] : Array.prototype.slice.call(el || []);
            if (clear && a && a.finished) a.finished.then(function () { els.forEach(function (x) { clear.forEach(function (p) { x.style[p] = ''; }); }); }, function () {});
            return a;
        } catch (e) { return null; }
    }

    /* ---------------------------------------------------------- page enter */
    var page = document.getElementById('ws-page');
    if (page && body.classList.contains('ws-fx-enter')) {
        play(page, { opacity: [0, 1], transform: ['translateY(10px)', 'translateY(0px)'] }, { duration: 0.45, ease: EASE }, ['opacity', 'transform']);
    }
    reveal();

    var top = document.querySelector('.ws-top');
    if (top) play(top, { opacity: [0, 1] }, { duration: 0.3, ease: EASE }, ['opacity']);

    // The menu staggers in once per session; after that, pages open quietly.
    var side = document.getElementById('ws-side');
    var seen;
    try { seen = sessionStorage.getItem('ws-fx-menu') === '1'; sessionStorage.setItem('ws-fx-menu', '1'); } catch (e) { seen = true; }
    if (side && !seen) {
        var items = Array.prototype.slice.call(side.querySelectorAll('.ws-side-item:not([hidden]), .ws-side-link:not([hidden])'), 0, 24);
        if (items.length) play(items, { opacity: [0, 1], transform: ['translateX(-8px)', 'translateX(0px)'] }, { duration: 0.34, ease: EASE, delay: stagger(0.022, { startDelay: 0.05 }) }, ['opacity', 'transform']);
    }

    // What is on screen when the page opens rises in, a beat after the page.
    function riseIn() {
        var vh = window.innerHeight;
        var els = Array.prototype.slice.call(document.querySelectorAll(
            '#ws-page :is(.ws-tool, .ws-kpi, .crm-kpi, .ws-stat, .b24-tile, .emp-pcard, .ws-launcher > a, [data-fx="rise"])'
        )).filter(function (el) { var r = el.getBoundingClientRect(); return r.height && r.top < vh && r.bottom > 0; }).slice(0, 18);
        if (els.length) play(els, { opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0px)'] }, { duration: 0.42, ease: EASE, delay: stagger(0.035, { startDelay: 0.08 }) }, ['opacity', 'transform']);
    }
    if (document.readyState === 'complete') requestAnimationFrame(riseIn);
    else window.addEventListener('load', function () { requestAnimationFrame(riseIn); }, { once: true });

    /* ------------------------------------------------------- menu highlight */
    var nav = document.getElementById('ws-side-nav');
    var shell = document.querySelector('.ws-shell');
    if (nav && side) {
        var glide = document.createElement('span');
        glide.className = 'ws-side-glide';
        glide.setAttribute('aria-hidden', 'true');
        nav.insertBefore(glide, nav.firstChild);
        var current = null, visible = false;
        nav.addEventListener('pointerover', function (e) {
            if (e.pointerType === 'touch') return;
            var it = e.target.closest('.ws-side-item, .ws-side-link, .ws-side-more');
            if (!it || !nav.contains(it) || it === current) return;
            if (side.classList.contains('editing') || (shell && shell.classList.contains('collapsed') && !shell.classList.contains('menu-open'))) return;
            current = it;
            var n = nav.getBoundingClientRect(), r = it.getBoundingClientRect();
            var y = r.top - n.top + nav.scrollTop;
            glide.style.height = r.height + 'px';
            glide.style.left = (r.left - n.left) + 'px';
            glide.style.width = r.width + 'px';
            glide.style.right = 'auto';
            if (!visible) {
                visible = true;
                animate(glide, { transform: 'translateY(' + y + 'px)' }, { duration: 0 });
                animate(glide, { opacity: 1 }, { duration: 0.14 });
            } else {
                animate(glide, { transform: 'translateY(' + y + 'px)', opacity: 1 }, SPRING);
            }
        });
        nav.addEventListener('pointerleave', function () {
            current = null; visible = false;
            animate(glide, { opacity: 0 }, { duration: 0.18 });
        });
    }

    /* ------------------------------------------------- popups, toasts, dialogs */
    var POPUPS = '.ws-menu, .ws-notif, .ws-pop, .b24-pop, .b24-filterpop, .mx-menu, .ws-help-pop';
    function popIn(el) {
        if (el.__wsFxAt && Date.now() - el.__wsFxAt < 250) return;
        el.__wsFxAt = Date.now();
        var notif = el.classList.contains('ws-notif');
        play(el, notif
            ? { opacity: [0, 1], transform: ['translateX(16px)', 'translateX(0px)'] }
            : { opacity: [0, 1], transform: ['translateY(-6px) scale(0.97)', 'translateY(0px) scale(1)'] },
            notif ? { duration: 0.26, ease: EASE } : POP, ['opacity', 'transform']);
    }
    function dialogIn(backdrop) {
        play(backdrop, { opacity: [0, 1] }, { duration: 0.18 }, ['opacity']);
        var panel = backdrop.querySelector('.ws-lite, [role="dialog"], .ws-modal, [data-ws="panel"]');
        if (panel) play(panel, { opacity: [0, 1], transform: ['translateY(12px) scale(0.98)', 'translateY(0px) scale(1)'] }, { duration: 0.28, ease: EASE }, ['opacity', 'transform']);
    }
    function toastIn(el) {
        play(el, { opacity: [0, 1], transform: ['translateY(14px) scale(0.96)', 'translateY(0px) scale(1)'] }, SPRING, ['opacity', 'transform']);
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
    var PRESSABLE = '.ws-btn, .b24-btn-create, .b24-btn-glass, [data-ws="primary"], .ws-tool, .ws-top-btn, .ws-userbtn, .lv-btn, [data-fx="press"]';
    function release(el) {
        if (!el || !el.__wsPressed) return;
        el.__wsPressed = false;
        play(el, { transform: 'scale(1)' }, PRESS, ['transform']);
    }
    document.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        var el = e.target.closest(PRESSABLE);
        if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
        el.__wsPressed = true;
        play(el, { transform: 'scale(0.97)' }, PRESS);
        var up = function () { release(el); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); };
        document.addEventListener('pointerup', up, true);
        document.addEventListener('pointercancel', up, true);
    }, true);

    document.dispatchEvent(new CustomEvent('ws-fx-ready'));
})();
