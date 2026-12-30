import { localePath } from "#shared/utils/locale";
import { queryText } from "#shared/utils/listing";

/** For the sign-in and registration pages: somebody signed in already goes straight to where they were going. */
export async function useSignIn() {
  const { prefix } = useI18n();
  const { get } = useApi();
  const returnUrl = safeReturnUrl(queryText(useRoute().query, "returnUrl"));
  const nuxt = useNuxtApp();
  const { data } = await usePageData("session", () => get<{ signedIn: boolean }>("/api/session"));
  if (data.value?.signedIn) await nuxt.runWithContext(() => navigateTo(import.meta.server ? localePath(prefix, returnUrl) : returnUrl));
  return {
    returnUrl,
    /** The browser loads the page anew: the header and every page now belong to the account. */
    finish: () => window.location.assign(localePath(prefix, returnUrl)),
  };
}
