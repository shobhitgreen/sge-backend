import { useEffect, useRef, useState } from 'react';
import { guardAdminNavigation } from './route.jsx';

function storedDraft(key, baseline) {
  try {
    const current = JSON.parse(sessionStorage.getItem(key));
    if (current?.baseline === JSON.stringify(baseline)) return current.value;
  } catch { /* An unavailable browser copy does not prevent editing. */ }
  return null;
}

export function useEditorDraft(key, initial) {
  const [baseline, setBaseline] = useState(initial);
  const [draft, setDraft] = useState(() => storedDraft(key, initial) ?? initial);
  const [backedUp, setBackedUp] = useState(draft);
  const [failedBackup, setFailedBackup] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const unsaved = useRef(dirty);
  unsaved.current = dirty;

  useEffect(() => {
    if (!dirty) return undefined;
    const write = () => {
      try {
        sessionStorage.setItem(key, JSON.stringify({ baseline: JSON.stringify(baseline), value: draft }));
        setBackedUp(draft);
        setFailedBackup(false);
      } catch { setFailedBackup(true); }
    };
    const timer = window.setTimeout(write, 600);
    const unload = (event) => {
      if (!unsaved.current) return;
      write();
      event.preventDefault();
      event.returnValue = true;
    };
    const unguard = guardAdminNavigation(() => {
      if (!unsaved.current) return true;
      write();
      return window.confirm('Leave the editor with changes that haven’t been saved to the CMS?');
    });
    window.addEventListener('beforeunload', unload);
    return () => {
      clearTimeout(timer);
      unguard();
      window.removeEventListener('beforeunload', unload);
    };
  }, [key, baseline, draft, dirty]);

  function clearCopy() {
    unsaved.current = false;
    try { sessionStorage.removeItem(key); }
    catch { /* A browser copy may be unavailable. */ }
  }

  function markSaved(value) {
    clearCopy();
    setBaseline(value);
    setDraft(value);
    setBackedUp(value);
  }

  return {
    draft, setDraft, dirty, markSaved, clearCopy,
    discard: () => markSaved(baseline),
    backupStatus: !dirty ? 'All changes saved' : failedBackup ? 'Browser backup unavailable' : backedUp === draft ? 'Backed up in this browser tab' : 'Backing up changes…',
  };
}
