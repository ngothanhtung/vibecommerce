/* Beauty Store theme behaviour: the hero palette, the mobile category menu and the cart badge nudge. Icons, dialogs and the rest come
   from Core.FrontStoreWeb ui.js. */
(() => {
    'use strict';

    // Mobile category menu toggle.
    function initMenuToggle() {
        const toggle = document.querySelector('[data-bs-menu-toggle]');
        const nav = document.getElementById('bs-nav');
        if (!toggle || !nav) { return; }

        toggle.addEventListener('click', () => {
            const open = toggle.getAttribute('aria-expanded') === 'true';
            toggle.setAttribute('aria-expanded', String(!open));
            nav.dataset.open = String(!open);
            nav.classList.toggle('tw:hidden', open);
        });
    }

    // Hero palette: the picked pan colours the smear under the headline.
    function initPalette() {
        const hero = document.querySelector('[data-bs-hero]');
        if (!hero) { return; }

        const pans = [...hero.querySelectorAll('[data-bs-shade]')];
        for (const pan of pans) {
            pan.addEventListener('click', () => {
                for (const other of pans) { other.setAttribute('aria-pressed', String(other === pan)); }
                hero.style.setProperty('--bs-shade', pan.dataset.bsShade);
                hero.querySelector('[data-bs-shade-name]').textContent = pan.getAttribute('aria-label');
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
        initPalette();
        initMenuToggle();
        initCartBadgeFeedback();
    });
})();
