/** Something the shopper started: `pending` until it is done. */
export function useTask() {
  const pending = ref(false);
  async function run(task: () => Promise<unknown>) {
    pending.value = true;
    try {
      await task();
    } finally {
      pending.value = false;
    }
  }
  return { pending, run };
}

/** Result of the last thing a form sent. */
export type FormMessage = { ok: boolean; text: string } | null;
