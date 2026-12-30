export default defineEventHandler(async (event) => {
  requireSameSite(event);
  const { email } = await readBody<{ email?: string }>(event);
  const res = await callStore(event, "/auth/forgot-password", { method: "POST", body: { email } });
  setResponseStatus(event, res.status);
  return res.ok ? null : problemOf(res);
});
