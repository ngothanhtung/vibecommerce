/** Form values as strings. */
export function formValues(form: EventTarget | null): Record<string, string> {
  return Object.fromEntries(Array.from(new FormData(form as HTMLFormElement).entries()).map(([k, v]) => [k, String(v)]));
}
