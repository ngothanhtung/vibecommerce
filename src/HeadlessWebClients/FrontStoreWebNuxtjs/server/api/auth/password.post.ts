/** Changes the password. The security stamp changes with it, so the API answers with a new pair of tokens. */
export default defineEventHandler(async (event) => {
  const { currentPassword, newPassword } = await readBody<Record<string, string | undefined>>(event);
  return signInWith(event, "/me/password", { currentPassword, newPassword });
});
