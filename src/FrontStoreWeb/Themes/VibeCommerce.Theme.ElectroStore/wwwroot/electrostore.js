/* Electro Store theme behaviour: the room slider of the hero, the mobile category menu and the cart badge nudge. Icons, dialogs and the rest come
   from Core.FrontStoreWeb ui.js. */
(() => {
    'use strict';

    // Mobile category menu toggle.
    function initMenuToggle() {
        const toggle = document.querySelector('[data-es-menu-toggle]');
        const nav = document.getElementById('es-nav');
        if (!toggle || !nav) { return; }

        toggle.addEventListener('click', () => {
            const open = toggle.getAttribute('aria-expanded') === 'true';
            toggle.setAttribute('aria-expanded', String(!open));
            nav.dataset.open = String(!open);
            nav.classList.toggle('tw:hidden', open);
        });
    }

    // --- The room of the hero, seen from a corner: 1 m = 54 units of the drawing, x runs to the right, y to the left. ---
    const METRE = 54;
    const WALL = 2.7;

    // Where things are in a room of this many square metres. Home/Index.cshtml holds the same numbers for 20 m².
    function roomLayout(area) {
        const w = Math.sqrt(area * 1.25);
        const d = area / w;
        const cx = 320 - (w - d) * 0.433 * METRE;
        const cy = 500 - (w + d) * 0.5 * METRE; // the front corner stays where it is
        const at = (x, y, z = 0) => [cx + (x - y) * 0.866 * METRE, cy + ((x + y) * 0.5 - z) * METRE].map(n => n.toFixed(1)).join(' ');
        const move = (x, y, z = 0) => `translate(${at(x, y, z)})`;

        let grid = '';
        for (let x = 1; x < w - 0.05; x++) { grid += `M${at(x, 0)}L${at(x, d)}`; }
        for (let y = 1; y < d - 0.05; y++) { grid += `M${at(0, y)}L${at(w, y)}`; }

        return {
            left: { points: [at(0, 0), at(0, d), at(0, d, WALL), at(0, 0, WALL)].join(' ') },
            right: { points: [at(0, 0), at(w, 0), at(w, 0, WALL), at(0, 0, WALL)].join(' ') },
            floor: { points: [at(0, 0), at(w, 0), at(w, d), at(0, d)].join(' ') },
            grid: { d: grid },
            window: { transform: move(0, d / 2, 1.1) },
            rug: { transform: move(w / 2 + 0.1, d / 2) },
            sofa: { transform: move(0.1, d / 2) },
            wall: { transform: move(w / 2 + 0.15, 0, 2) },
            tower: { transform: move(w / 2 + 0.15, 0) },
            plant: { transform: move(w - 0.45, 0.45) },
        };
    }

    // Cooling power for a room with a ceiling below 3 m: 600 BTU for each square metre, rounded up to a size that is made.
    function coolingPower(area) {
        return [9000, 12000, 18000].find(btu => area * 600 <= btu) ?? 24000;
    }

    // Hero: the slider changes the room, the air conditioner for it and the address of the button.
    function initRoom() {
        const hero = document.querySelector('[data-es-hero]');
        if (!hero) { return; }

        const range = hero.querySelector('input[type="range"]');
        const part = name => hero.querySelector(`[data-es-part="${name}"]`);
        const show = () => {
            const area = Number(range.value);
            const btu = coolingPower(area);
            for (const [name, attributes] of Object.entries(roomLayout(area))) {
                for (const [attribute, value] of Object.entries(attributes)) { part(name).setAttribute(attribute, value); }
            }
            const standing = btu > 18000;
            part('wall').style.display = standing ? 'none' : '';
            part('tower').style.display = standing ? '' : 'none';

            range.style.setProperty('--es-fill', `${(area - range.min) / (range.max - range.min) * 100}%`);
            range.setAttribute('aria-valuetext', `${area} m², ${btu} BTU`);
            hero.querySelector('[data-es-area]').textContent = area;
            hero.querySelector('[data-es-btu]').textContent = btu;
            hero.querySelector('[data-es-kind]').textContent = standing ? hero.dataset.standing : hero.dataset.wall;
            const link = hero.querySelector('[data-es-link]');
            link.href = `${link.dataset.esLink}?query=${btu}%20BTU`;
        };
        range.addEventListener('input', show);
        show(); // the browser may have kept the last position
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
        initRoom();
        initMenuToggle();
        initCartBadgeFeedback();
    });
})();
