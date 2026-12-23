import { createContext, useContext } from 'react';

/** { user, setUser, config, now, notify } */
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);
