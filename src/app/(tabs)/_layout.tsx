
import { Ionicons } from '@expo/vector-icons';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  PanResponder,
  View,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';

const TAB_ROUTES = [
  '/(tabs)',
  '/(tabs)/map',
  '/(tabs)/messages',
  '/(tabs)/profile',
];

const EDGE_WIDTH = 28;
const SWIPE_DISTANCE = 60;

export default function TabLayout() {
  const { colors } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [hasUnreadMessages, setHasUnreadMessages] = useState(false);
  const unreadRefreshInFlightRef = useRef(false);
  const unreadRefreshPendingRef = useRef(false);

  const currentTab = pathname.endsWith('/profile')
    ? 3
    : pathname.endsWith('/messages')
      ? 2
      : pathname.endsWith('/map')
        ? 1
        : 0;

  const refreshUnreadStatus = useCallback(async () => {
    if (unreadRefreshInFlightRef.current) {
      unreadRefreshPendingRef.current = true;
      return;
    }

    unreadRefreshInFlightRef.current = true;

    try {
      do {
        unreadRefreshPendingRef.current = false;
        const { data, error } = await supabase.rpc('list_my_conversations');

        if (error) throw error;
        if (!Array.isArray(data)) {
          throw new Error('Conversation status returned an unexpected response.');
        }

        setHasUnreadMessages(
          data.some((conversation) => Number(conversation.unread_count) > 0)
        );
      } while (unreadRefreshPendingRef.current);
    } catch (error) {
      console.warn('Could not refresh unread message status.', error);
    } finally {
      unreadRefreshInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    const initialRefresh = setTimeout(() => {
      void refreshUnreadStatus();
    }, 0);

    const channel = supabase
      .channel('messages-tab-unread')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
        },
        () => {
          void refreshUnreadStatus();
        }
      )
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(
            'Messages unread Realtime updates are unavailable.',
            error
          );
        }
      });

    return () => {
      clearTimeout(initialRefresh);
      void supabase.removeChannel(channel);
    };
  }, [refreshUnreadStatus]);

  const panResponder = useMemo(() => {
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => {
        const fromEdge =
          gesture.x0 <= EDGE_WIDTH ||
          gesture.x0 >= Dimensions.get('window').width - EDGE_WIDTH;

        const horizontalSwipe =
          Math.abs(gesture.dx) > 18 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;

        return fromEdge && horizontalSwipe;
      },

      onPanResponderRelease: (_, gesture) => {
        if (Math.abs(gesture.dx) < SWIPE_DISTANCE) {
          return;
        }

        if (gesture.dx < 0 && currentTab < TAB_ROUTES.length - 1) {
          router.navigate(TAB_ROUTES[currentTab + 1] as any);
        } else if (gesture.dx > 0 && currentTab > 0) {
          router.navigate(TAB_ROUTES[currentTab - 1] as any);
        }
      },
    });
  }, [currentTab, router]);

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.teal,
          tabBarInactiveTintColor: colors.muted,

          tabBarStyle: {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: 68,
            paddingTop: 8,
            paddingBottom: 8,
            elevation: 8,
          },

          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '600',
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: (props) => (
              <Ionicons
                name={props.focused ? 'home' : 'home-outline'}
                size={props.size}
                color={String(props.color)}
              />
            ),
          }}
        />

        <Tabs.Screen
          name="map"
          options={{
            title: 'Map',
            tabBarIcon: (props) => (
              <Ionicons
                name={props.focused ? 'map' : 'map-outline'}
                size={props.size}
                color={String(props.color)}
              />
            ),
          }}
        />

        <Tabs.Screen
          name="messages"
          listeners={{
            focus: () => {
              void refreshUnreadStatus();
            },
          }}
          options={{
            title: 'Messages',
            tabBarIcon: (props) => (
              <View style={{ width: props.size, height: props.size }}>
                <Ionicons
                  name={
                    props.focused
                      ? 'chatbubbles'
                      : 'chatbubbles-outline'
                  }
                  size={props.size}
                  color={String(props.color)}
                />
                {hasUnreadMessages ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: -1,
                      right: -2,
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      backgroundColor: '#E53935',
                      borderColor: colors.card,
                      borderWidth: 1,
                    }}
                  />
                ) : null}
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: (props) => (
              <Ionicons
                name={props.focused ? 'person' : 'person-outline'}
                size={props.size}
                color={String(props.color)}
              />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}
