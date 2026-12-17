export const toast: { message: { text: string; error: boolean } | null } = $state({ message: null });

let timer: ReturnType<typeof setTimeout> | undefined;

/** Show a short message at the bottom of the screen. */
export function flash(text: string, error = false): void {
  toast.message = { text, error };
  clearTimeout(timer);
  timer = setTimeout(() => (toast.message = null), error ? 8000 : 4000);
}
