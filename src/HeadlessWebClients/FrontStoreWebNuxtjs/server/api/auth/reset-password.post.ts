export default defineEventHandler(async (event) => {
  requireSameSite(event);
  const { email, code, newPassword } = await readBody<Record<string, string | undefined>>(event);
  const res = await callStore(event, "/auth/reset-password", { method: "POST", body: { email, code, newPassword } });
  setResponseStatus(event, res.ok ? 200 : res.status);
  return res.ok ? null : problemOf(res);
});
