import { createContext } from 'react';

// Desk links resume an open tab. Explicit tool links always use their own URL.
export const TabLocation = createContext<(path: string) => string>(path => path);
