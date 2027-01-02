/* Home Store theme behaviour: the painted wall of the hero, the mobile category menu and the cart badge nudge. Icons, dialogs and the rest come
   from Core.FrontStoreWeb ui.js. */
(() => {
    'use strict';

    // Mobile category menu toggle.
    function initMenuToggle() {
        const toggle = document.querySelector('[data-hs-menu-toggle]');
        const nav = document.getElementById('hs-nav');
        if (!toggle || !nav) { return; }

        toggle.addEventListener('click', () => {
            const open = toggle.getAttribute('aria-expanded') === 'true';
            toggle.setAttribute('aria-expanded', String(!open));
            nav.dataset.open = String(!open);
            nav.classList.toggle('tw:hidden', open);
        });
    }

    // Hero: a paint chip paints the wall. Each room picture is fetched the first time it is wanted.
    function initPaint() {
        const hero = document.querySelector('[data-hs-hero]');
        if (!hero) { return; }

        const chips = [...hero.querySelectorAll('[data-hs-paint]')];
        const room = key => hero.querySelector(`[data-hs-wall="${key}"]`);
        const load = key => {
            const image = room(key);
            if (image.dataset.src) {
                image.src = image.dataset.src;
                delete image.dataset.src;
            }
            return image.decode().catch(() => { });
        };

        for (const chip of chips) {
            const key = chip.dataset.hsPaint;
            chip.addEventListener('pointerenter', () => load(key));
            chip.addEventListener('focus', () => load(key));
            chip.addEventListener('click', async () => {
                for (const other of chips) { other.setAttribute('aria-pressed', String(other === chip)); }
                await load(key);
                if (chip.getAttribute('aria-pressed') !== 'true') { return; } // another chip was picked meanwhile
                hero.dataset.wall = key;
                for (const image of hero.querySelectorAll('[data-hs-wall]')) { image.classList.toggle('is-on', image === room(key)); }
            });
        }
    }

    // Nudge the cart icon when the badge count changes (add to cart, cart page).
    function initCartBadgeFeedback() {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { return; }

        for (const badge of document.querySelectorAll('.cart-badge .badge')) {
            new MutationObserver(() => {
                const target = badge.closest('.cart-badge');
                target.classList.remove('animate__animated', 'animate__headShake');
                void target.offsetWidth; // restart the animation
                target.classList.add('animate__animated', 'animate__headShake');
            }).observe(badge, { childList: true, characterData: true, subtree: true });
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        initPaint();
        initMenuToggle();
        initCartBadgeFeedback();
    });
})();
