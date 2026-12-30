export default defineEventHandler(async (event) => {
  const { email, password } = await readBody<{ email?: string; password?: string }>(event);
  return signInWith(event, "/auth/login", { email, password });
});
