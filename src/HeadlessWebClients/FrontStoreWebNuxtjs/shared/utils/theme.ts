/** Themes with a colour set in app/assets/css/main.css (`html[data-theme=…]`) and a logo in public/brand; others look like Vibe. */
const THEMES = ["GreenStore", "FashionStore", "BeautyStore", "HomeStore", "ElectroStore", "Vibe"];

/** The colour set for the storefront theme picked in the back office. */
export function themeOf(store: { theme?: string | null }): string {
  return store.theme && THEMES.includes(store.theme) ? store.theme : "Vibe";
}

export function logoOf(store: { theme?: string | null }): string {
  return `/brand/${themeOf(store)}.svg`;
}
