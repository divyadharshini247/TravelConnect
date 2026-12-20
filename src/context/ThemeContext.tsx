
import {
    createContext,
    ReactNode,
    useContext,
    useState,
} from 'react';

type ThemeMode = 'light' | 'dark';

type ThemeColors = {
  background: string;
  card: string;
  teal: string;
  deepOcean: string;
  coral: string;
  gold: string;
  text: string;
  secondaryText: string;
  muted: string;
  border: string;
  seaMist: string;
  white: string;
};

const lightColors: ThemeColors = {
  background: '#F7F5EF',
  card: '#FFFFFF',
  teal: '#087E83',
  deepOcean: '#064F54',
  coral: '#E66B42',
  gold: '#E7B957',
  text: '#263B3B',
  secondaryText: '#536966',
  muted: '#8A9995',
  border: '#D9E1DC',
  seaMist: '#D8E9E4',
  white: '#FFFFFF',
};

const darkColors: ThemeColors = {
  background: '#102426',
  card: '#1B3436',
  teal: '#45B9B2',
  deepOcean: '#D8E9E4',
  coral: '#F08A68',
  gold: '#E7C76D',
  text: '#F7F5EF',
  secondaryText: '#C0D0CC',
  muted: '#91A7A2',
  border: '#355052',
  seaMist: '#294344',
  white: '#FFFFFF',
};

type ThemeContextType = {
  mode: ThemeMode;
  colors: ThemeColors;
  toggleTheme: () => void;
  setMode: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextType | undefined>(
  undefined
);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>('light');

  const colors = mode === 'light' ? lightColors : darkColors;

  const toggleTheme = () => {
    setMode((current) =>
      current === 'light' ? 'dark' : 'light'
    );
  };

  return (
    <ThemeContext.Provider
      value={{
        mode,
        colors,
        toggleTheme,
        setMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error(
      'useTheme must be used inside ThemeProvider'
    );
  }

  return context;
}
