export function onRouterTransitionStart(href: string) {
  // Dispatch synchronously so the listener participates in Next's React transition.
  window.dispatchEvent(new CustomEvent("devrank:navigate", { detail: href }));
}
