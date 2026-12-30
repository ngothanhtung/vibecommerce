import type { Region } from "#shared/types/store";

const known = new Map<string, Promise<Region[]>>();

/** Regions of a location path ("countries/VN/states-provinces"), loaded in the browser once per path. */
export function useRegions(path: () => string | null) {
  const { get } = useApi();
  const regions = ref<Region[]>([]);

  async function load(wanted: string | null) {
    regions.value = [];
    if (!wanted) return;
    let list = known.get(wanted);
    if (!list) {
      list = get<Region[]>(`/api/store/${wanted}`);
      known.set(wanted, list);
      list.catch(() => known.delete(wanted));
    }
    const loaded = await list.catch(() => []);
    if (path() === wanted) regions.value = loaded;
  }
  onMounted(() => watch(path, load, { immediate: true }));
  return regions;
}
