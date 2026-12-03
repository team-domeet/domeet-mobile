type Option<T> = { value: T; label: string };

function readOptions<T>(raw: string | undefined, isValue: (value: unknown) => value is T): Option<T>[] {
  if (!raw) return [];
  try {
    const items: unknown = JSON.parse(raw);
    if (!Array.isArray(items)) return [];
    const options: Option<T>[] = [];
    const values = new Set<T>();
    for (const item of items) {
      if (!item || !isValue(item.value) || typeof item.label !== 'string' ||
        !item.label.trim() || values.has(item.value)) return [];
      values.add(item.value);
      options.push({ value: item.value, label: item.label.trim() });
    }
    return options;
  } catch {
    return [];
  }
}

export const signupRegions = readOptions(process.env.EXPO_PUBLIC_SIGNUP_REGIONS,
  (value): value is string => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 20);

export const signupInterests = readOptions(process.env.EXPO_PUBLIC_SIGNUP_INTERESTS,
  (value): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 32767);
