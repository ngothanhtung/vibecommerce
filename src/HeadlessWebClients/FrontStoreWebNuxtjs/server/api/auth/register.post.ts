export default defineEventHandler(async (event) => {
  const { email, password, fullName, phoneNumber } = await readBody<Record<string, string | undefined>>(event);
  return signInWith(event, "/auth/register", { email, password, fullName, phoneNumber });
});
