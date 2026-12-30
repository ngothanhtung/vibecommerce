export default defineEventHandler((event) => {
  requireSameSite(event);
  clearTokens(event);
  return null;
});
