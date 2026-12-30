import "server-only";

import { langOf, translator } from "./i18n";
import { getCulture, getPrefix } from "./public-data";

/** UI translator of the page (Server Components and metadata), with its language and address prefix. */
export async function getT() {
  const [culture, prefix] = await Promise.all([getCulture(), getPrefix()]);
  const lang = langOf(culture);
  return { t: translator(lang), lang, culture, prefix };
}
