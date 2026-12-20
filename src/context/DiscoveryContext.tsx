
import {
    createContext,
    ReactNode,
    useContext,
    useState,
} from 'react';

type DiscoveryContextType = {
  nearbyDiscovery: boolean;
  setNearbyDiscovery: (value: boolean) => void;
};

const DiscoveryContext = createContext<DiscoveryContextType | undefined>(
  undefined
);

export function DiscoveryProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [nearbyDiscovery, setNearbyDiscovery] = useState(false);

  return (
    <DiscoveryContext.Provider
      value={{ nearbyDiscovery, setNearbyDiscovery }}
    >
      {children}
    </DiscoveryContext.Provider>
  );
}

export function useDiscovery() {
  const context = useContext(DiscoveryContext);

  if (!context) {
    throw new Error(
      'useDiscovery must be used inside DiscoveryProvider'
    );
  }

  return context;
}
