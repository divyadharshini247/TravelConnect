
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useDiscovery } from '../../context/DiscoveryContext';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';

type Profile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  location: string;
  avatar: string;
  interests: string[];
  discovery_enabled: boolean;
};

export default function ProfileScreen() {
  const router = useRouter();

  const { nearbyDiscovery, setNearbyDiscovery } = useDiscovery();
  const { mode, colors, toggleTheme } = useTheme();
  const logoutInFlight = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileRefreshing, setProfileRefreshing] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [discoverySaving, setDiscoverySaving] = useState(false);
  const [discoveryError, setDiscoveryError] = useState('');
  const profileRequestId = useRef(0);
  const profileLoadCount = useRef(0);
  const profileRefreshInFlight = useRef(false);
  const discoverySaveInFlight = useRef(false);

  const styles = createStyles(colors, mode);

  const loadProfile = useCallback(async () => {
    profileLoadCount.current += 1;
    const requestId = ++profileRequestId.current;
    setProfileLoading(true);
    setProfileError('');
    setDiscoveryError('');

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) {
        if (requestId === profileRequestId.current) {
          setProfile(null);
          setNearbyDiscovery(false);
          setProfileError('Please sign in again to view your profile.');
        }
        return;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select(
          'id, username, display_name, bio, location, avatar, interests, discovery_enabled'
        )
        .eq('id', user.id)
        .maybeSingle();

      if (error) throw error;
      if (requestId === profileRequestId.current) {
        setProfile(data);
        setNearbyDiscovery(data?.discovery_enabled ?? false);
        if (!data) {
          setProfileError(
            'Your profile could not be found. Complete your profile before enabling discovery.'
          );
        }
      }
    } catch (error) {
      if (requestId === profileRequestId.current) {
        setProfile(null);
        setNearbyDiscovery(false);
        setProfileError(
          error instanceof Error
            ? error.message
            : 'Could not load your profile. Please try again.'
        );
      }
    } finally {
      if (requestId === profileRequestId.current) {
        setProfileLoading(false);
      }
      profileLoadCount.current -= 1;
    }
  }, [setNearbyDiscovery]);

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => {
        void loadProfile();
      }, 0);

      return () => {
        clearTimeout(timer);
        profileRequestId.current += 1;
      };
    }, [loadProfile])
  );

  const refreshProfile = useCallback(async () => {
    if (
      profileRefreshInFlight.current ||
      profileLoadCount.current > 0 ||
      discoverySaveInFlight.current
    ) {
      return;
    }

    profileRefreshInFlight.current = true;
    setProfileRefreshing(true);

    try {
      await loadProfile();
    } finally {
      profileRefreshInFlight.current = false;
      setProfileRefreshing(false);
    }
  }, [loadProfile]);

  const handleDiscoveryChange = async (value: boolean) => {
    if (
      discoverySaveInFlight.current ||
      profileLoading ||
      !profile ||
      profileError
    ) {
      return;
    }

    discoverySaveInFlight.current = true;
    const previousValue = profile.discovery_enabled;
    setDiscoverySaving(true);
    setDiscoveryError('');
    setNearbyDiscovery(value);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user || user.id !== profile.id) {
        throw new Error('Your session changed. Reload your profile and try again.');
      }

      const { data, error } = await supabase
        .from('profiles')
        .update({ discovery_enabled: value })
        .eq('id', user.id)
        .select('id, discovery_enabled')
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        throw new Error('Your profile setting was not saved. Please try again.');
      }

      setNearbyDiscovery(data.discovery_enabled);
      setProfile((currentProfile) =>
        currentProfile?.id === user.id
          ? { ...currentProfile, discovery_enabled: data.discovery_enabled }
          : currentProfile
      );
    } catch (error) {
      setNearbyDiscovery(previousValue);
      setDiscoveryError(
        error instanceof Error
          ? error.message
          : 'Could not save your discovery setting. Please try again.'
      );
    } finally {
      discoverySaveInFlight.current = false;
      setDiscoverySaving(false);
    }
  };

  const handleLogout = async () => {
    if (logoutInFlight.current) return;

    logoutInFlight.current = true;
    setLoggingOut(true);
    setLogoutError('');
    let navigationRequested = false;

    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        setLogoutError(error.message);
        return;
      }

      router.replace('/login');
      navigationRequested = true;
    } catch (error) {
      setLogoutError(
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      if (!navigationRequested) {
        logoutInFlight.current = false;
        setLoggingOut(false);
      }
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={mode === 'dark' ? 'light-content' : 'dark-content'} />

      <View style={styles.waveContainer} pointerEvents="none">
        <Svg
          width="100%"
          height="190"
          viewBox="0 0 400 190"
          preserveAspectRatio="none"
        >
          <Path
            d="M0 0 H400 V65 C330 115 270 35 200 75 C125 120 65 45 0 95 Z"
            fill={colors.seaMist}
          />
          <Path
            d="M0 0 H400 V45 C325 90 270 25 195 60 C115 100 65 40 0 75 Z"
            fill={colors.teal}
            opacity={0.22}
          />
          <Path
            d="M0 0 H400 V30 C325 72 270 15 200 45 C125 80 60 25 0 55 Z"
            fill={colors.coral}
            opacity={0.20}
          />
          <Path
            d="M0 0 H400 V18 C325 48 265 10 195 30 C120 55 65 15 0 35 Z"
            fill={colors.gold}
            opacity={0.35}
          />
        </Svg>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={profileRefreshing}
            onRefresh={() => void refreshProfile()}
            tintColor={colors.teal}
            colors={[colors.teal]}
            progressBackgroundColor={colors.card}
          />
        }
      >
        {/* HEADER */}
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>YOUR JOURNEY</Text>
            <Text style={styles.title}>My Profile</Text>
          </View>

          <Pressable
            style={styles.settingsButton}
            onPress={() =>
              setProfileNotice('More settings will be available in a future update.')
            }
          >
            <Ionicons
              name="settings-outline"
              size={22}
              color={colors.deepOcean}
            />
          </Pressable>
        </View>

        {profileNotice ? (
          <Text style={styles.inlineNotice}>{profileNotice}</Text>
        ) : null}

        {/* PROFILE IDENTITY */}
        {profileLoading ? (
          <View style={[styles.profileCard, styles.profileStatus]}>
            <ActivityIndicator size="small" color={colors.teal} />
            <Text style={styles.profileStatusText}>Loading your profile...</Text>
          </View>
        ) : profileError ? (
          <View style={styles.profileCard}>
            <Text accessibilityRole="alert" style={styles.inlineError}>
              {profileError}
            </Text>
            <Pressable style={styles.editButton} onPress={() => void loadProfile()}>
              <Text style={styles.editButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : profile ? (
          <View style={styles.profileCard}>
            <View style={styles.profileTop}>
              <View style={styles.avatarOuter}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarEmoji}>
                    {profile.avatar || '🧑🏻‍🚀'}
                  </Text>
                </View>

                <View style={styles.avatarEdit}>
                  <Ionicons name="camera" size={13} color={colors.white} />
                </View>
              </View>

              <View style={styles.identity}>
                <Text style={styles.name}>{profile.display_name}</Text>
                <Text style={styles.username}>@{profile.username}</Text>

                <View style={styles.travellerTag}>
                  <Ionicons
                    name="compass-outline"
                    size={13}
                    color={colors.teal}
                  />
                  <Text style={styles.travellerTagText}>TRAVELLER</Text>
                </View>
              </View>
            </View>

            <View style={styles.profileDivider} />

            <Text style={styles.bio}>
              {profile.bio || 'No bio added yet.'}
            </Text>
            <Text style={styles.locationText}>
              {profile.location ? `Based in ${profile.location}` : 'Location not added.'}
            </Text>

            <Pressable
              style={styles.editButton}
              onPress={() => router.push('/edit-profile')}
            >
              <Ionicons
                name="create-outline"
                size={17}
                color={colors.white}
              />
              <Text style={styles.editButtonText}>Edit Profile</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.profileCard}>
            <Text style={styles.name}>Profile not completed</Text>
            <Text style={styles.bio}>
              Complete your profile to add your travel details.
            </Text>
            <Pressable
              style={styles.editButton}
              onPress={() => router.push('/create-profile')}
            >
              <Text style={styles.editButtonText}>Complete Profile</Text>
            </Pressable>
          </View>
        )}

        {/* INTERESTS */}
        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>Things I Love</Text>
              <Text style={styles.sectionSubtitle}>
                Your travel interests
              </Text>
            </View>

            <Ionicons
              name="heart-outline"
              size={23}
              color={colors.coral}
            />
          </View>

          <View style={styles.interestsContainer}>
            {profile?.interests?.length ? profile.interests.map((interest, index) => (
              <View
                key={`${interest}-${index}`}
                style={[
                  styles.interestChip,
                  index % 3 === 0 && styles.interestChipTeal,
                  index % 3 === 1 && styles.interestChipCoral,
                  index % 3 === 2 && styles.interestChipGold,
                ]}
              >
                <Ionicons
                  name="heart-outline"
                  size={16}
                  color={
                    index % 3 === 0
                      ? colors.teal
                      : index % 3 === 1
                      ? colors.coral
                      : colors.gold
                  }
                />

                <Text style={styles.interestText}>
                  {interest}
                </Text>
              </View>
            )) : (
              !profileLoading && !profileError && (
                <Text style={styles.emptyInterests}>
                  {profile ? 'No interests selected yet.' : 'No profile interests available.'}
                </Text>
              )
            )}
          </View>
        </View>

        {/* NEARBY DISCOVERY */}
        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>
                Nearby Connections
              </Text>
              <Text style={styles.sectionSubtitle}>
                Choose how others discover you
              </Text>
            </View>

            <Ionicons
              name="people-outline"
              size={23}
              color={colors.teal}
            />
          </View>

          <View style={styles.discoveryCard}>
            <View style={styles.discoveryTop}>
              <View style={styles.discoveryIcon}>
                <Ionicons
                  name="radio-outline"
                  size={23}
                  color={colors.teal}
                />
              </View>

              <View style={styles.discoveryDetails}>
                <Text style={styles.discoveryTitle}>
                  Nearby Discovery
                </Text>
                <Text style={styles.discoveryDescription}>
                  Let travellers around you find your profile.
                </Text>
              </View>

              <Switch
                value={nearbyDiscovery}
                onValueChange={(value) => void handleDiscoveryChange(value)}
                disabled={
                  profileLoading ||
                  discoverySaving ||
                  !profile ||
                  Boolean(profileError)
                }
                trackColor={{
                  false: colors.border,
                  true: colors.teal,
                }}
                thumbColor={colors.white}
              />
            </View>

            {profileLoading || discoverySaving ? (
              <View style={styles.discoveryFeedback}>
                <ActivityIndicator size="small" color={colors.teal} />
                <Text style={styles.discoveryFeedbackText}>
                  {profileLoading
                    ? 'Loading saved setting...'
                    : 'Saving your setting...'}
                </Text>
              </View>
            ) : null}

            {discoveryError ? (
              <Text accessibilityRole="alert" style={styles.discoveryError}>
                {discoveryError}
              </Text>
            ) : null}

            <View style={styles.discoveryDivider} />

            <View style={styles.privacyRow}>
              <Ionicons
                name="shield-checkmark"
                size={20}
                color={colors.teal}
              />

              <View style={styles.privacyDetails}>
                <Text style={styles.privacyTitle}>
                  Your privacy matters
                </Text>

                <Text style={styles.privacyDescription}>
                  {nearbyDiscovery
                    ? 'Your profile is enabled for discovery. Only an approximate area should be shared, never your exact GPS location.'
                    : 'Your profile is hidden from nearby discovery. You can still browse other travellers.'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* APPEARANCE */}
        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>Appearance</Text>
              <Text style={styles.sectionSubtitle}>
                Make TravelConnect yours
              </Text>
            </View>

            <Ionicons
              name="color-palette-outline"
              size={23}
              color={colors.teal}
            />
          </View>

          <View style={styles.appearanceCard}>
            <View style={styles.appearanceInfo}>
              <View style={styles.appearanceIcon}>
                <Ionicons
                  name={mode === 'dark' ? 'moon' : 'sunny'}
                  size={23}
                  color={colors.teal}
                />
              </View>

              <View style={styles.appearanceDetails}>
                <Text style={styles.appearanceTitle}>
                  {mode === 'dark' ? 'Dark Mode' : 'Light Mode'}
                </Text>

                <Text style={styles.appearanceDescription}>
                  {mode === 'dark'
                    ? 'Comfortable colours for darker environments.'
                    : 'Warm and bright TravelConnect experience.'}
                </Text>
              </View>

              <Switch
                value={mode === 'dark'}
                onValueChange={toggleTheme}
                trackColor={{
                  false: colors.border,
                  true: colors.teal,
                }}
                thumbColor={colors.white}
              />
            </View>

            <View style={styles.appearanceDivider} />

            <View style={styles.modeLabels}>
              <View style={styles.modeLabel}>
                <Ionicons
                  name="sunny-outline"
                  size={16}
                  color={mode === 'light' ? colors.teal : colors.muted}
                />
                <Text
                  style={[
                    styles.modeLabelText,
                    mode === 'light' && styles.selectedModeText,
                  ]}
                >
                  Light
                </Text>
              </View>

              <View style={styles.modeLabel}>
                <Ionicons
                  name="moon-outline"
                  size={16}
                  color={mode === 'dark' ? colors.teal : colors.muted}
                />
                <Text
                  style={[
                    styles.modeLabelText,
                    mode === 'dark' && styles.selectedModeText,
                  ]}
                >
                  Dark
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* ACCOUNT */}
        <View style={styles.accountSection}>
          <Text style={styles.accountLabel}>ACCOUNT</Text>

          {logoutError ? (
            <Text accessibilityRole="alert" style={styles.inlineError}>
              {logoutError}
            </Text>
          ) : null}

          <Pressable
            style={[
              styles.logoutButton,
              loggingOut && styles.logoutButtonDisabled,
            ]}
            onPress={handleLogout}
            disabled={loggingOut}
          >
            <Ionicons
              name="log-out-outline"
              size={20}
              color={colors.coral}
            />

            <Text style={styles.logoutText}>
              {loggingOut ? 'Logging out…' : 'Log Out'}
            </Text>

            <View style={{ flex: 1 }} />

            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.muted}
            />
          </Pressable>
        </View>

        {/* FOOTER */}
        <View style={styles.footer}>
          <Text style={styles.footerBrand}>TravelConnect</Text>
          <Text style={styles.footerTagline}>
            Different Paths. One Connection.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>['colors'],
  mode: 'light' | 'dark'
) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    waveContainer: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 190,
    },

    content: {
      paddingHorizontal: 20,
      paddingTop: 10,
      paddingBottom: 35,
    },

    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 23,
    },

    inlineNotice: {
      color: colors.teal,
      fontSize: 12,
      lineHeight: 18,
      marginTop: -12,
      marginBottom: 16,
    },

    eyebrow: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 2,
      color: colors.teal,
      marginBottom: 5,
    },

    title: {
      fontSize: 27,
      fontWeight: '800',
      color: colors.deepOcean,
    },

    settingsButton: {
      width: 44,
      height: 44,
      borderRadius: 15,
      backgroundColor: colors.seaMist,
      alignItems: 'center',
      justifyContent: 'center',
    },

    profileCard: {
      backgroundColor: colors.card,
      borderRadius: 22,
      padding: 19,
      borderWidth: 1,
      borderColor: colors.border,
    },

    profileStatus: {
      minHeight: 125,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },

    profileStatusText: {
      fontSize: 12,
      color: colors.secondaryText,
    },

    profileTop: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    avatarOuter: {
      position: 'relative',
    },

    avatar: {
      width: 82,
      height: 82,
      borderRadius: 41,
      backgroundColor: colors.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 3,
      borderColor: colors.background,
    },

    avatarEmoji: {
      fontSize: 42,
    },

    avatarEdit: {
      position: 'absolute',
      right: -2,
      bottom: 1,
      width: 27,
      height: 27,
      borderRadius: 14,
      backgroundColor: colors.teal,
      borderWidth: 2,
      borderColor: colors.card,
      justifyContent: 'center',
      alignItems: 'center',
    },

    identity: {
      flex: 1,
      marginLeft: 15,
    },

    name: {
      fontSize: 21,
      fontWeight: '800',
      color: colors.deepOcean,
    },

    username: {
      fontSize: 13,
      color: colors.muted,
      marginTop: 3,
    },

    travellerTag: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      backgroundColor: colors.seaMist,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
      gap: 5,
      marginTop: 9,
    },

    travellerTagText: {
      fontSize: 9,
      fontWeight: '800',
      letterSpacing: 0.8,
      color: colors.teal,
    },

    profileDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 17,
    },

    bio: {
      fontSize: 13,
      color: colors.secondaryText,
      lineHeight: 21,
    },

    locationText: {
      fontSize: 12,
      color: colors.muted,
      marginTop: 8,
    },

    editButton: {
      flexDirection: 'row',
      backgroundColor: colors.teal,
      paddingHorizontal: 19,
      paddingVertical: 12,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 18,
    },

    editButtonText: {
      color: colors.white,
      fontSize: 13,
      fontWeight: '700',
    },

    section: {
      marginTop: 29,
    },

    sectionHeading: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 15,
    },

    sectionTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.deepOcean,
    },

    sectionSubtitle: {
      fontSize: 12,
      color: colors.secondaryText,
      marginTop: 4,
    },

    interestsContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },

    interestChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingHorizontal: 13,
      paddingVertical: 11,
      borderRadius: 13,
      borderWidth: 1,
    },

    interestChipTeal: {
      backgroundColor: colors.seaMist,
      borderColor: colors.border,
    },

    interestChipCoral: {
      backgroundColor: mode === 'dark' ? '#49332F' : '#F9E8E0',
      borderColor: mode === 'dark' ? '#68443A' : '#F0D5C8',
    },

    interestChipGold: {
      backgroundColor: mode === 'dark' ? '#453D2C' : '#F7F0DE',
      borderColor: mode === 'dark' ? '#655638' : '#E9DFC1',
    },

    interestText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.text,
    },

    emptyInterests: {
      color: colors.secondaryText,
      fontSize: 12,
      lineHeight: 18,
    },

    discoveryCard: {
      backgroundColor: colors.card,
      borderRadius: 19,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },

    discoveryTop: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    discoveryFeedback: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 10,
    },

    discoveryFeedbackText: {
      fontSize: 11,
      color: colors.secondaryText,
    },

    discoveryError: {
      color: colors.coral,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 10,
    },

    discoveryIcon: {
      width: 43,
      height: 43,
      borderRadius: 13,
      backgroundColor: colors.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },

    discoveryDetails: {
      flex: 1,
      marginLeft: 12,
      marginRight: 5,
    },

    discoveryTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.deepOcean,
    },

    discoveryDescription: {
      fontSize: 11,
      color: colors.secondaryText,
      lineHeight: 16,
      marginTop: 4,
    },

    discoveryDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 16,
    },

    privacyRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 11,
    },

    privacyDetails: {
      flex: 1,
    },

    privacyTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: colors.deepOcean,
    },

    privacyDescription: {
      fontSize: 11,
      color: colors.secondaryText,
      lineHeight: 17,
      marginTop: 5,
    },

    appearanceCard: {
      backgroundColor: colors.card,
      borderRadius: 19,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },

    appearanceInfo: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    appearanceIcon: {
      width: 43,
      height: 43,
      borderRadius: 13,
      backgroundColor: colors.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },

    appearanceDetails: {
      flex: 1,
      marginLeft: 12,
      marginRight: 5,
    },

    appearanceTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: colors.deepOcean,
    },

    appearanceDescription: {
      fontSize: 11,
      color: colors.secondaryText,
      lineHeight: 16,
      marginTop: 4,
    },

    appearanceDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 15,
    },

    modeLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },

    modeLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },

    modeLabelText: {
      fontSize: 12,
      color: colors.muted,
      fontWeight: '600',
    },

    selectedModeText: {
      color: colors.teal,
      fontWeight: '800',
    },

    accountSection: {
      marginTop: 30,
    },

    accountLabel: {
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.6,
      color: colors.muted,
      marginBottom: 11,
    },

    logoutButton: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 15,
      gap: 10,
    },

    logoutButtonDisabled: {
      opacity: 0.6,
    },

    logoutText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.coral,
    },

    inlineError: {
      color: colors.coral,
      fontSize: 12,
      lineHeight: 18,
      marginBottom: 10,
    },

    footer: {
      alignItems: 'center',
      marginTop: 30,
    },

    footerBrand: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.teal,
      letterSpacing: 0.5,
    },

    footerTagline: {
      fontSize: 10,
      color: colors.muted,
      marginTop: 5,
    },
  });
}
