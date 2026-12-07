import { createContext, useContext, useSyncExternalStore } from 'react';

export const ReaderContext = createContext(null);
export function useReader() {
  const store = useContext(ReaderContext);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
export function useReaderCommand() {
  return useContext(ReaderContext).dispatch;
}
