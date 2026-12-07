import { useLayoutEffect, useRef, useState } from 'react';
import { ReaderContext } from './ReaderContext.jsx';
import { createReaderStore } from './reader/view-store.mjs';
import { createReader } from './reader/controller.mjs';
import ReaderHeader from './features/reader/ReaderHeader.jsx';
import ReaderWorkspace from './features/reader/ReaderWorkspace.jsx';
import ColorPalette from './features/reader/ColorPalette.jsx';
import AppearanceControls from './features/appearance/AppearanceControls.jsx';
import ReaderOverlays from './features/reader/ReaderOverlays.jsx';
import TransferDialog from './features/reader/TransferDialog.jsx';
import NoteDialog from './features/reader/NoteDialog.jsx';
import BookmarkDialog from './features/reader/BookmarkDialog.jsx';
import HelpDialog from './features/reader/HelpDialog.jsx';
import PasswordDialog from './features/reader/PasswordDialog.jsx';

export default function App() {
  const root = useRef(null);
  const [store] = useState(createReaderStore);
  useLayoutEffect(() => {
    const reader = createReader(root.current, store);
    return () => reader.dispose();
  }, [store]);

  return (
    <ReaderContext.Provider value={store}>
      <div ref={root} className="reader-app">
        <ReaderHeader />
        <ReaderWorkspace />
        <AppearanceControls />
        <ColorPalette />
        <ReaderOverlays />
        <TransferDialog />
        <NoteDialog />
        <BookmarkDialog />
        <HelpDialog />
        <PasswordDialog />
      </div>
    </ReaderContext.Provider>
  );
}
