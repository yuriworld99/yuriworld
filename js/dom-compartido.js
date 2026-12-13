// Observación compartida de cambios estructurales del documento.
const callbacks = new Set();
let observer;

export function observarDOM(callback) {
  if (!observer) {
    observer = new MutationObserver(function (records) {
      for (const fn of Array.from(callbacks)) {
        try {
          Promise.resolve(fn(records)).catch(console.error);
        } catch (error) {
          console.error(error);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
  callbacks.add(callback);
}
