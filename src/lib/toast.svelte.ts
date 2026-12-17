export interface ToastAction {
  label: string;
  run: () => void;
}

export const toast: { message: { text: string; error: boolean; action?: ToastAction } | null } = $state({ message: null });

let timer: ReturnType<typeof setTimeout> | undefined;

/** Show a short message at the bottom of the screen, optionally with an action such as Undo. */
export function flash(text: string, error = false, action?: ToastAction): void {
  toast.message = { text, error, action };
  clearTimeout(timer);
  timer = setTimeout(() => (toast.message = null), error || action ? 8000 : 4000);
}
