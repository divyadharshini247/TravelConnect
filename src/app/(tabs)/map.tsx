
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MapView, {
  Marker,
  UrlTile,
  type Region,
} from 'react-native-maps';

import { useDiscovery } from '../../context/DiscoveryContext';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';

// GEOAPIFY API KEY FROM .env
const GEOAPIFY_API_KEY =
  process.env.EXPO_PUBLIC_GEOAPIFY_API_KEY || '';

type DiscoverableProfile = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar: string | null;
  bio: string | null;
  interests: string[] | null;
};

const DEFAULT_REGION: Region = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 30,
  longitudeDelta: 30,
};

export default function MapScreen() {
  const mapRef = useRef<MapView | null>(null);

  const { nearbyDiscovery } = useDiscovery();
  const { colors: themeColors, mode } = useTheme();

  const COLORS = {
    background: themeColors.background,
    card: themeColors.card,
    teal: themeColors.teal,
    deepOcean: themeColors.deepOcean,
    coral: themeColors.coral,
    gold: themeColors.gold,
    seaMist: themeColors.seaMist,
    white: themeColors.white,
    text: themeColors.text,
    muted: themeColors.secondaryText,
    border: themeColors.border,

    lightCardText:
      mode === 'dark' ? '#263B3B' : themeColors.deepOcean,

    lightCardMuted:
      mode === 'dark' ? '#536966' : themeColors.secondaryText,

    surface:
      mode === 'dark' ? themeColors.card : '#FFFDF7',

    mapBackground:
      mode === 'dark' ? '#172D30' : '#DCE9DD',
  };

  const styles = createStyles(COLORS);

  const [currentLocation, setCurrentLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [hasPermission, setHasPermission] = useState(false);

  const [locationMessage, setLocationMessage] = useState(
    'Finding your location...'
  );
  const [locationError, setLocationError] = useState('');
  const [mapNotice, setMapNotice] = useState(
    GEOAPIFY_API_KEY
      ? ''
      : 'Map tiles are unavailable until the Geoapify key is configured.'
  );
  const locationRequestInFlight = useRef(false);

  const [discoverableProfiles, setDiscoverableProfiles] = useState<
    DiscoverableProfile[]
  >([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryRefreshing, setDiscoveryRefreshing] = useState(false);
  const [discoveryError, setDiscoveryError] = useState('');
  const discoveryRequestId = useRef(0);
  const discoveryLoadInFlight = useRef(false);
  const discoveryLoadCount = useRef(0);
  const discoveryRefreshInFlight = useRef(false);

  const getCurrentLocation = useCallback(async () => {
    if (locationRequestInFlight.current) return;

    locationRequestInFlight.current = true;

    try {
      let permission = await Location.getForegroundPermissionsAsync();

      if (permission.status === 'undetermined') {
        permission = await Location.requestForegroundPermissionsAsync();
      }

      if (permission.status !== 'granted') {
        setHasPermission(false);
        setCurrentLocation(null);
        setLocationMessage('Location permission is off');
        setLocationError(
          'Allow location access in your device settings to show your position.'
        );
        return;
      }

      setHasPermission(true);
      setLocationError('');

      const result = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const coords = {
        latitude: result.coords.latitude,
        longitude: result.coords.longitude,
      };

      setCurrentLocation(coords);

      const newRegion: Region = {
        ...coords,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015,
      };

      mapRef.current?.animateToRegion(newRegion, 1000);

      setLocationMessage('Your current location');
    } catch (error) {
      setLocationMessage('Unable to find your location');
      setLocationError(
        error instanceof Error
          ? error.message
          : 'Please check your phone location settings and try again.'
      );
    } finally {
      locationRequestInFlight.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void getCurrentLocation();
    }, 0);

    return () => clearTimeout(timer);
  }, [getCurrentLocation]);

  const loadNearbyProfiles = useCallback(async () => {
    discoveryLoadCount.current += 1;
    discoveryLoadInFlight.current = true;
    const requestId = ++discoveryRequestId.current;
    setDiscoveryLoading(true);
    setDiscoveryError('');

    try {
      const { data, error } = await supabase.rpc(
        'search_discoverable_profiles',
        { p_limit: 50, p_offset: 0 }
      );

      if (error) throw error;
      if (!Array.isArray(data)) {
        throw new Error('The discovery service returned an unexpected response.');
      }

      if (requestId === discoveryRequestId.current) {
        setDiscoverableProfiles(data);
      }
    } catch (error) {
      if (requestId === discoveryRequestId.current) {
        setDiscoveryError(
          error instanceof Error
            ? error.message
            : 'Could not load discovery profiles. Please try again.'
        );
      }
    } finally {
      if (requestId === discoveryRequestId.current) {
        setDiscoveryLoading(false);
      }
      discoveryLoadCount.current -= 1;
      discoveryLoadInFlight.current = discoveryLoadCount.current > 0;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadNearbyProfiles();
      return () => {
        discoveryRequestId.current += 1;
      };
    }, [loadNearbyProfiles])
  );

  const refreshNearbyProfiles = useCallback(async () => {
    if (
      discoveryRefreshInFlight.current ||
      discoveryLoadInFlight.current
    ) {
      return;
    }

    discoveryRefreshInFlight.current = true;
    setDiscoveryRefreshing(true);

    try {
      await loadNearbyProfiles();
    } finally {
      discoveryRefreshInFlight.current = false;
      setDiscoveryRefreshing(false);
    }
  }, [loadNearbyProfiles]);

  const goToMyLocation = () => {
    if (locationRequestInFlight.current) return;

    setLoading(true);
    void getCurrentLocation();
  };

  const showDiscoveryInfo = () => {
    setMapNotice(
      nearbyDiscovery
        ? 'Nearby Discovery is ON. Your profile can be discovered by nearby travellers.'
        : 'Nearby Discovery is OFF. Your profile is hidden from nearby travellers. You can still explore the map.'
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
      />

      {/* FULL SCREEN GEOAPIFY MAP */}
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={DEFAULT_REGION}
        showsUserLocation={false}
        showsMyLocationButton={false}
        showsCompass
        toolbarEnabled
        mapType={Platform.OS === 'android' ? 'none' : 'standard'}
      >
        {/* GEOAPIFY MAP TILES */}
        {GEOAPIFY_API_KEY ? (
          <UrlTile
            urlTemplate={`https://maps.geoapify.com/v1/tile/osm-carto/{z}/{x}/{y}.png?apiKey=${GEOAPIFY_API_KEY}`}
            maximumZ={20}
            flipY={false}
            tileSize={256}
          />
        ) : null}

        {/* CUSTOM CURRENT LOCATION MARKER */}
        {hasPermission && currentLocation && (
          <Marker
            coordinate={currentLocation}
            anchor={{ x: 0.5, y: 0.5 }}
            zIndex={10}
          >
            <View style={styles.myLocationMarker}>
              <View style={styles.myLocationMarkerInner}>
                <Ionicons
                  name="navigate"
                  size={23}
                  color="#FFFFFF"
                />
              </View>
            </View>
          </Marker>
        )}

      </MapView>

      {/* GEOAPIFY ATTRIBUTION */}
      <View style={styles.attribution} pointerEvents="none">
        <Text style={styles.attributionText}>
          © Geoapify | © OpenStreetMap contributors
        </Text>
      </View>

      {/* TOP HEADER */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Explore</Text>
          <Text style={styles.subtitle}>
            Different paths. One connection.
          </Text>
        </View>

        <Pressable
          style={styles.discoveryButton}
          onPress={showDiscoveryInfo}
        >
          <Ionicons
            name="people-outline"
            size={22}
            color={COLORS.white}
          />
        </Pressable>
      </View>

      {/* LOCATION STATUS */}
      <View style={styles.locationCard}>
        <View style={styles.locationIcon}>
          <Ionicons
            name="navigate"
            size={19}
            color={COLORS.teal}
          />
        </View>

        <View style={styles.locationText}>
          <Text style={styles.locationTitle}>
            {locationMessage}
          </Text>

          <Text style={styles.locationSubtitle}>
            {hasPermission
              ? 'Your exact location is visible only on your device'
              : 'Enable location to explore nearby'}
          </Text>
          {locationError ? (
            <Text accessibilityRole="alert" style={styles.locationError}>
              {locationError}
            </Text>
          ) : null}
          {mapNotice ? (
            <Text style={styles.mapNotice}>{mapNotice}</Text>
          ) : null}
        </View>

        {loading && (
          <ActivityIndicator
            size="small"
            color={COLORS.teal}
          />
        )}
      </View>

      {/* MAP LABEL */}
      <View style={styles.mapLabel}>
        <View style={styles.liveDot} />

        <Text style={styles.mapLabelText}>
          Profiles for discovery
        </Text>
      </View>

      {/* CURRENT LOCATION BUTTON */}
      <Pressable
        style={[styles.myLocationButton, loading && styles.locationButtonLoading]}
        onPress={goToMyLocation}
        disabled={loading}
      >
        <Ionicons
          name="locate"
          size={24}
          color={COLORS.teal}
        />
      </Pressable>

      {/* DISCOVERY PROFILES: profile cards are shown without map coordinates. */}
      <View style={styles.bottomCard}>
        <View style={styles.bottomHeader}>
          <View style={styles.bottomIcon}>
            <Ionicons
              name="compass-outline"
              size={23}
              color={COLORS.teal}
            />
          </View>

          <View style={styles.bottomText}>
            <Text style={styles.bottomTitle}>Discoverable travellers</Text>

            <Text style={styles.bottomSubtitle}>
              Opt-in profiles only. User locations are not shown.
            </Text>
          </View>
        </View>

        <ScrollView
          style={styles.discoveryList}
          contentContainerStyle={styles.discoveryListContent}
          nestedScrollEnabled
          showsVerticalScrollIndicator
          refreshControl={
            <RefreshControl
              refreshing={discoveryRefreshing}
              onRefresh={() => void refreshNearbyProfiles()}
              enabled={!discoveryLoading}
              tintColor={COLORS.teal}
              colors={[COLORS.teal]}
              progressBackgroundColor={COLORS.white}
            />
          }
        >
          {discoveryLoading ? (
            <View style={styles.discoveryStatus}>
              <ActivityIndicator size="small" color={COLORS.teal} />
              <Text style={styles.discoveryStatusText}>
                Loading profiles...
              </Text>
            </View>
          ) : discoveryError ? (
            <View style={styles.discoveryStatus}>
              <Text accessibilityRole="alert" style={styles.discoveryError}>
                {discoveryError}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refreshNearbyProfiles()}
              >
                <Text style={styles.discoveryRetry}>Try again</Text>
              </Pressable>
            </View>
          ) : discoverableProfiles.length === 0 ? (
            <Text style={styles.discoveryStatusText}>
              No travellers have enabled discovery yet.
            </Text>
          ) : (
            discoverableProfiles.map((profile) => (
              <View key={profile.id} style={styles.discoveryProfile}>
                <View style={styles.discoveryAvatar}>
                  <Text style={styles.discoveryAvatarText}>
                    {profile.avatar || '🧑🏻‍🚀'}
                  </Text>
                </View>
                <View style={styles.discoveryProfileInfo}>
                  <Text style={styles.discoveryName} numberOfLines={1}>
                    {profile.display_name?.trim() ||
                      profile.username?.trim() ||
                      'Traveler'}
                  </Text>
                  {profile.username ? (
                    <Text style={styles.discoveryUsername} numberOfLines={1}>
                      @{profile.username}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </View>
  );
}

function createStyles(COLORS: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
    },

    map: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },

    attribution: {
      position: 'absolute',
      left: 12,
      bottom: '37%',
      backgroundColor: 'rgba(255,255,255,0.88)',
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: 6,
      elevation: 2,
    },

    attributionText: {
      fontSize: 9,
      color: '#263B3B',
    },

    header: {
      position: 'absolute',
      top: 48,
      left: 16,
      right: 16,
      backgroundColor: COLORS.surface,
      borderRadius: 20,
      padding: 16,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      elevation: 5,
    },

    title: {
      fontSize: 23,
      fontWeight: '800',
      color: COLORS.deepOcean,
    },

    subtitle: {
      fontSize: 11,
      color: COLORS.muted,
      marginTop: 4,
    },

    discoveryButton: {
      width: 45,
      height: 45,
      borderRadius: 15,
      backgroundColor: COLORS.teal,
      alignItems: 'center',
      justifyContent: 'center',
    },

    locationCard: {
      position: 'absolute',
      top: 125,
      left: 16,
      right: 16,
      backgroundColor: COLORS.white,
      borderRadius: 17,
      padding: 12,
      flexDirection: 'row',
      alignItems: 'center',
      elevation: 4,
      gap: 11,
    },

    locationIcon: {
      width: 39,
      height: 39,
      borderRadius: 13,
      backgroundColor: COLORS.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },

    locationText: {
      flex: 1,
    },

    locationTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: COLORS.lightCardText,
    },

    locationSubtitle: {
      fontSize: 10,
      color: COLORS.lightCardMuted,
      marginTop: 4,
    },

    locationError: {
      color: COLORS.coral,
      fontSize: 10,
      lineHeight: 15,
      marginTop: 5,
    },

    mapNotice: {
      color: COLORS.teal,
      fontSize: 10,
      lineHeight: 15,
      marginTop: 5,
    },

    mapLabel: {
      position: 'absolute',
      top: 190,
      left: 17,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: COLORS.white,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 20,
      elevation: 3,
      gap: 7,
    },

    liveDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: COLORS.teal,
    },

    mapLabelText: {
      fontSize: 11,
      fontWeight: '700',
      color: COLORS.lightCardText,
    },

    myLocationMarker: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: 'rgba(8, 126, 131, 0.20)',
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: COLORS.teal,
    },

    myLocationMarkerInner: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.teal,
      borderWidth: 2,
      borderColor: '#FFFFFF',
      justifyContent: 'center',
      alignItems: 'center',
    },

    myLocationButton: {
      position: 'absolute',
      right: 18,
      bottom: '37%',
      width: 49,
      height: 49,
      backgroundColor: COLORS.white,
      borderRadius: 16,
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 5,
    },

    locationButtonLoading: {
      opacity: 0.6,
    },

    bottomCard: {
      position: 'absolute',
      bottom: 15,
      left: 16,
      right: 16,
      maxHeight: '34%',
      backgroundColor: COLORS.surface,
      borderRadius: 19,
      padding: 15,
      gap: 9,
      elevation: 5,
    },

    bottomHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },

    bottomIcon: {
      width: 43,
      height: 43,
      borderRadius: 14,
      backgroundColor: COLORS.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },

    bottomText: {
      flex: 1,
    },

    bottomTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: COLORS.deepOcean,
    },

    bottomSubtitle: {
      fontSize: 10,
      color: COLORS.muted,
      marginTop: 4,
      lineHeight: 15,
    },

    discoveryList: {
      maxHeight: 145,
      minHeight: 48,
    },

    discoveryListContent: {
      gap: 8,
      paddingBottom: 4,
    },

    discoveryStatus: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 42,
      gap: 8,
    },

    discoveryStatusText: {
      color: COLORS.lightCardMuted,
      fontSize: 11,
      lineHeight: 16,
    },

    discoveryError: {
      flex: 1,
      color: COLORS.coral,
      fontSize: 10,
      lineHeight: 15,
    },

    discoveryRetry: {
      color: COLORS.teal,
      fontSize: 11,
      fontWeight: '800',
      paddingVertical: 8,
    },

    discoveryProfile: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingVertical: 4,
    },

    discoveryAvatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: COLORS.seaMist,
      alignItems: 'center',
      justifyContent: 'center',
    },

    discoveryAvatarText: {
      fontSize: 18,
    },

    discoveryProfileInfo: {
      flex: 1,
      minWidth: 0,
    },

    discoveryName: {
      color: COLORS.lightCardText,
      fontSize: 11,
      fontWeight: '800',
    },

    discoveryUsername: {
      color: COLORS.lightCardMuted,
      fontSize: 9,
      marginTop: 2,
    },
  });
}
