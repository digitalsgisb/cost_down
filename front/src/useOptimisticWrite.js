import { useEffect, useRef, useState } from 'react';

// Activities, users and the catalog share department IDs. Allow browsing during
// a write, but never build another write from an unconfirmed record or ID.
export function useOptimisticWrite() {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function write({ preview, saving, success, request, commit, rollback }) {
    if (inFlight.current) return;
    inFlight.current = true;
    setNotice(null);
    setPending({ ...preview, text: saving });
    try {
      const saved = await request();
      commit?.(saved);
      setNotice(saved?.warning ? { text: saved.warning, error: true } : { text: success });
    } catch (error) {
      // Clearing the preview reveals the last confirmed data.
      rollback?.(error);
      if (preview.admin || !rollback) setNotice({ text: error.message, error: true });
    } finally {
      setPending(null);
      inFlight.current = false;
    }
  }

  return { pending, write, notice: pending || notice, dismiss: () => setNotice(null) };
}
