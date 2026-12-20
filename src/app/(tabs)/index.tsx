
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { supabase } from '../../lib/supabase';

type Chapter = {
  id: string;
  user_id: string;
  title: string;
  location: string | null;
  trip_date: string | null;
  story: string;
  created_at: string;
  photos: ChapterPhoto[];
};

type ChapterPhoto = {
  id: string;
  user_id: string;
  chapter_id: string;
  storage_path: string;
  mime_type: string;
  created_at: string;
  signedUrl: string;
};

type PendingPhoto = {
  id: string;
  uri: string;
  mimeType: string;
};

type ChapterRow = Omit<Chapter, 'photos'> & {
  travel_chapter_photos: Omit<ChapterPhoto, 'signedUrl'>[];
};

type DiscoverableProfile = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar: string | null;
  bio: string | null;
  interests: string[] | null;
};

type ConnectionRequest = {
  request_id: string;
  direction: 'incoming' | 'outgoing';
  other_user_id: string;
  username: string | null;
  display_name: string | null;
  avatar: string | null;
  created_at: string;
};

const MONTHS = [
  'January', 'February', 'March', 'April',
  'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December',
];

const PHOTO_BUCKET = 'travel-chapter-photos';
const MAX_CHAPTER_PHOTOS = 5;
const MAX_PHOTO_BYTES = 6 * 1024 * 1024;
const PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
];

function toDatabaseDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isValidDatabaseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const [, yearText, monthText, dayText] = match;
  const date = new Date(
    Date.UTC(Number(yearText), Number(monthText) - 1, Number(dayText))
  );

  return (
    date.getUTCFullYear() === Number(yearText) &&
    date.getUTCMonth() === Number(monthText) - 1 &&
    date.getUTCDate() === Number(dayText)
  );
}

function formatDatabaseDate(value: string | null) {
  if (!value) return 'Date not added';
  const [yearText, monthText, dayText] = value.split('-');
  const monthIndex = Number(monthText) - 1;
  if (!MONTHS[monthIndex] || !dayText) return value;
  return `${Number(dayText)} ${MONTHS[monthIndex]} ${yearText}`;
}

function getPhotoMimeType(asset: ImagePicker.ImagePickerAsset) {
  const mimeType = asset.mimeType?.toLowerCase();
  if (mimeType && PHOTO_MIME_TYPES.includes(mimeType)) return mimeType;

  const fileName = (asset.fileName || asset.uri).toLowerCase();
  if (/\.(jpe?g)(?:[?#].*)?$/.test(fileName)) return 'image/jpeg';
  if (/\.png(?:[?#].*)?$/.test(fileName)) return 'image/png';
  if (/\.webp(?:[?#].*)?$/.test(fileName)) return 'image/webp';
  if (/\.heic(?:[?#].*)?$/.test(fileName)) return 'image/heic';
  return null;
}

async function readPhotoBytes(uri: string) {
  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    if (!response.ok) {
      throw new Error('Could not read the selected photo.');
    }
    return response.arrayBuffer();
  }

  const { File } = await import('expo-file-system');
  return new File(uri).arrayBuffer();
}

export default function HomeScreen() {
  const router = useRouter();

  const theme = useTheme();
  const themeColors = theme.colors as Record<string, string>;
  const mode = theme.mode;

  const COLORS = {
    background: themeColors.background,
    teal: themeColors.teal,
    deepOcean: themeColors.deepOcean,
    coral: themeColors.coral,
    gold: themeColors.gold,
    seaMist: themeColors.seaMist,
    white: themeColors.white,
    charcoal: themeColors.text,
    muted: themeColors.secondaryText,
    border: themeColors.border,

    // Text used on white cards
    lightCardText:
      mode === 'dark' ? '#263B3B' : themeColors.deepOcean,

    lightCardMuted:
      mode === 'dark' ? '#536966' : themeColors.secondaryText,

    paper: mode === 'dark' ? themeColors.card : '#FFFDF7',
    paperLine: mode === 'dark' ? themeColors.border : '#E9E3D6',

    mapBackground: mode === 'dark' ? '#294344' : '#DCE9DD',
    mapRoad: mode === 'dark' ? '#456062' : '#F8F4E9',

    inputPlaceholder:
      mode === 'dark' ? '#91A7A2' : '#9AA6A0',
  };

  const styles = createStyles(COLORS);

  const today = new Date();

  const [month, setMonth] = useState(today.getMonth());
  const [year, setYear] = useState(today.getFullYear());
  const [selectedDay, setSelectedDay] = useState(today.getDate());

  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(true);
  const [chaptersError, setChaptersError] = useState('');
  const chapterRequestId = useRef(0);

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterLocation, setChapterLocation] = useState('');
  const [chapterStory, setChapterStory] = useState('');
  const [chapterDate, setChapterDate] = useState('');
  const [chapterTitleError, setChapterTitleError] = useState('');
  const [chapterStoryError, setChapterStoryError] = useState('');
  const [chapterDateError, setChapterDateError] = useState('');
  const [editorFeedback, setEditorFeedback] = useState('');
  const [savingChapter, setSavingChapter] = useState(false);
  const saveInFlight = useRef(false);
  const [chapterPhotos, setChapterPhotos] = useState<ChapterPhoto[]>([]);
  const [photosToRemove, setPhotosToRemove] = useState<ChapterPhoto[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [pickingPhotos, setPickingPhotos] = useState(false);
  const [deletingChapter, setDeletingChapter] = useState(false);
  const deleteInFlight = useRef(false);
  const [discoverableProfiles, setDiscoverableProfiles] = useState<
    DiscoverableProfile[]
  >([]);
  const [connectionRequests, setConnectionRequests] = useState<
    ConnectionRequest[]
  >([]);
  const [acceptedConnections, setAcceptedConnections] = useState<
    ConnectionRequest[]
  >([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState('');
  const [peopleNotice, setPeopleNotice] = useState('');
  const [peopleActionId, setPeopleActionId] = useState('');
  const peopleRequestId = useRef(0);
  const [homeRefreshing, setHomeRefreshing] = useState(false);
  const homeRefreshInFlight = useRef(false);
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);

  const loadChapters = useCallback(async (preserveExisting = false) => {
    const requestId = ++chapterRequestId.current;
    if (!preserveExisting) setChapters([]);
    setChaptersLoading(true);
    setChaptersError('');

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) {
        throw new Error('Sign in to view your private travel chapters.');
      }

      const chapterRows: ChapterRow[] = [];
      const pageSize = 200;
      let offset = 0;

      while (true) {
        const { data, error } = await supabase
          .from('travel_chapters')
          .select(
            'id, user_id, title, story, trip_date, location, created_at, travel_chapter_photos(id, user_id, chapter_id, storage_path, mime_type, created_at)'
          )
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .range(offset, offset + pageSize - 1);

        if (error) throw error;

        const page = (data || []) as typeof chapterRows;
        chapterRows.push(...page);
        if (page.length < pageSize) break;
        offset += pageSize;
      }

      const allPhotos = chapterRows.flatMap(
        (chapter) => chapter.travel_chapter_photos || []
      );
      let signedUrlsByPath = new Map<string, string>();

      if (allPhotos.length > 0) {
        const { data, error } = await supabase.storage
          .from(PHOTO_BUCKET)
          .createSignedUrls(
            allPhotos.map((photo) => photo.storage_path),
            3600
          );

        if (error) throw error;
        if (!data) throw new Error('Could not load your private chapter photos.');

        signedUrlsByPath = new Map(
          data.map((item, index) => {
            if (item.error || !item.signedUrl) {
              throw new Error(item.error || 'Could not load a chapter photo.');
            }
            return [allPhotos[index].storage_path, item.signedUrl];
          })
        );
      }

      if (requestId === chapterRequestId.current) {
        setChapters(
          chapterRows.map(({ travel_chapter_photos, ...chapter }) => ({
            ...chapter,
            photos: (travel_chapter_photos || []).map((photo) => ({
              ...photo,
              signedUrl: signedUrlsByPath.get(photo.storage_path) || '',
            })),
          }))
        );
      }
    } catch (error) {
      if (requestId === chapterRequestId.current) {
        setChaptersError(
          error instanceof Error
            ? error.message
            : 'Could not load your chapters. Please try again.'
        );
      }
    } finally {
      if (requestId === chapterRequestId.current) {
        setChaptersLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadChapters();
      return () => {
        chapterRequestId.current += 1;
      };
    }, [loadChapters])
  );

  const loadPeople = useCallback(async () => {
    const requestId = ++peopleRequestId.current;
    setPeopleLoading(true);
    setPeopleError('');

    try {
      const [
        { data: profiles, error: profilesError },
        { data: requests, error: requestsError },
      ] = await Promise.all([
        supabase.rpc('search_discoverable_profiles', {
          p_limit: 50,
          p_offset: 0,
        }),
        supabase.rpc('list_my_connection_requests', {
          p_limit: 50,
          p_offset: 0,
        }),
      ]);

      if (profilesError) throw profilesError;
      if (requestsError) throw requestsError;
      if (!Array.isArray(profiles) || !Array.isArray(requests)) {
        throw new Error('The discovery service returned an unexpected response.');
      }

      if (requestId === peopleRequestId.current) {
        setDiscoverableProfiles(profiles);
        setConnectionRequests(requests);
      }
    } catch (error) {
      if (requestId === peopleRequestId.current) {
        setPeopleError(
          error instanceof Error
            ? error.message
            : 'Could not load travellers and requests. Please try again.'
        );
      }
    } finally {
      if (requestId === peopleRequestId.current) {
        setPeopleLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadPeople();
      return () => {
        peopleRequestId.current += 1;
      };
    }, [loadPeople])
  );

  useFocusEffect(
    useCallback(() => {
      let isFocused = true;
      let channel: ReturnType<typeof supabase.channel> | null = null;
      let refreshInFlight = false;
      let refreshPending = false;

      const refreshUnreadStatus = async (userId: string) => {
        if (!isFocused) return;
        if (refreshInFlight) {
          refreshPending = true;
          return;
        }

        refreshInFlight = true;
        try {
          do {
            refreshPending = false;
            const { count, error } = await supabase
              .from('notifications')
              .select('id', { count: 'exact', head: true })
              .eq('user_id', userId)
              .is('read_at', null);

            if (error) throw error;
            if (isFocused) setHasUnreadNotifications((count ?? 0) > 0);
          } while (refreshPending && isFocused);
        } catch (error) {
          if (isFocused) {
            console.warn('Could not refresh unread notifications.', error);
          }
        } finally {
          refreshInFlight = false;
        }
      };

      const startUnreadUpdates = async () => {
        try {
          const {
            data: { user },
            error,
          } = await supabase.auth.getUser();

          if (error) throw error;
          if (!isFocused) return;
          if (!user) {
            setHasUnreadNotifications(false);
            return;
          }

          channel = supabase
            .channel(`home-notifications:${user.id}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'notifications',
                filter: `user_id=eq.${user.id}`,
              },
              () => {
                void refreshUnreadStatus(user.id);
              }
            )
            .subscribe((status, subscriptionError) => {
              if (!isFocused) return;
              if (
                status === 'CHANNEL_ERROR' ||
                status === 'TIMED_OUT'
              ) {
                console.warn(
                  'Notification Realtime updates are unavailable.',
                  subscriptionError
                );
              }
            });

          await refreshUnreadStatus(user.id);
        } catch (error) {
          if (isFocused) {
            console.warn('Could not start notification updates.', error);
          }
        }
      };

      void startUnreadUpdates();

      return () => {
        isFocused = false;
        if (channel) void supabase.removeChannel(channel);
      };
    }, [])
  );

  const refreshHome = useCallback(async () => {
    if (
      homeRefreshInFlight.current ||
      chaptersLoading ||
      peopleLoading ||
      saveInFlight.current ||
      deleteInFlight.current ||
      peopleActionId
    ) {
      return;
    }

    homeRefreshInFlight.current = true;
    setHomeRefreshing(true);

    try {
      await Promise.all([loadChapters(true), loadPeople()]);
    } finally {
      homeRefreshInFlight.current = false;
      setHomeRefreshing(false);
    }
  }, [
    chaptersLoading,
    deleteInFlight,
    loadChapters,
    loadPeople,
    peopleActionId,
    peopleLoading,
    saveInFlight,
  ]);

  const sendConnectionRequest = async (profile: DiscoverableProfile) => {
    if (peopleActionId) return;

    setPeopleActionId(profile.id);
    setPeopleNotice('');

    try {
      const { data, error } = await supabase.rpc('send_connection_request', {
        p_recipient_id: profile.id,
      });

      if (error) throw error;
      if (typeof data !== 'string' || !data) {
        throw new Error('The connection request was not confirmed.');
      }

      setPeopleNotice('Connection request sent.');
      await loadPeople();
    } catch (error) {
      setPeopleNotice(
        error instanceof Error
          ? error.message
          : 'Could not send the connection request. Please try again.'
      );
    } finally {
      setPeopleActionId('');
    }
  };

  const respondToConnectionRequest = async (
    request: ConnectionRequest,
    accept: boolean
  ) => {
    if (peopleActionId) return;

    const actionId = `${request.request_id}:${accept ? 'accept' : 'decline'}`;
    setPeopleActionId(actionId);
    setPeopleNotice('');

    try {
      const { data, error } = await supabase.rpc(
        'respond_to_connection_request',
        {
          p_request_id: request.request_id,
          p_accept: accept,
        }
      );

      if (error) throw error;
      if (data !== (accept ? 'accepted' : 'declined')) {
        throw new Error('The connection request response was not confirmed.');
      }

      if (accept) {
        setAcceptedConnections((current) => [
          request,
          ...current.filter(
            (connection) => connection.other_user_id !== request.other_user_id
          ),
        ]);
      }
      setPeopleNotice(
        accept ? 'Connection accepted.' : 'Connection request declined.'
      );
      await loadPeople();
    } catch (error) {
      setPeopleNotice(
        error instanceof Error
          ? error.message
          : 'Could not update the connection request. Please try again.'
      );
    } finally {
      setPeopleActionId('');
    }
  };

  const openConversation = async (connection: ConnectionRequest) => {
    if (peopleActionId) return;

    setPeopleActionId(connection.other_user_id);
    setPeopleNotice('');

    try {
      const { data, error } = await supabase.rpc(
        'start_direct_conversation',
        { p_other_user_id: connection.other_user_id }
      );

      if (error) throw error;
      if (typeof data !== 'string' || !data) {
        throw new Error('The conversation could not be opened.');
      }

      router.push({
        pathname: '/chat',
        params: {
          conversation_id: data,
          other_user_id: connection.other_user_id,
          name:
            connection.display_name?.trim() ||
            connection.username?.trim() ||
            'Traveler',
          avatar: connection.avatar || '',
        },
      });
    } catch (error) {
      setPeopleNotice(
        error instanceof Error
          ? error.message
          : 'Could not open this conversation. Please try again.'
      );
    } finally {
      setPeopleActionId('');
    }
  };

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay = new Date(year, month, 1).getDay();

  const selectedDateText = `${selectedDay} ${MONTHS[month]} ${year}`;
  const selectedDateISO = toDatabaseDate(year, month, selectedDay);
  const selectedDayChapters = chapters.filter(
    (chapter) => chapter.trip_date === selectedDateISO
  );

  const goToPreviousMonth = () => {
    if (month === 0) {
      setMonth(11);
      setYear(previous => previous - 1);
    } else {
      setMonth(previous => previous - 1);
    }

    setSelectedDay(1);
  };

  const goToNextMonth = () => {
    if (month === 11) {
      setMonth(0);
      setYear(previous => previous + 1);
    } else {
      setMonth(previous => previous + 1);
    }

    setSelectedDay(1);
  };

  const resetEditor = () => {
    setEditingChapterId(null);
    setChapterTitle('');
    setChapterLocation('');
    setChapterStory('');
    setChapterDate('');
    setChapterTitleError('');
    setChapterStoryError('');
    setChapterDateError('');
    setEditorFeedback('');
    setChapterPhotos([]);
    setPhotosToRemove([]);
    setPendingPhotos([]);
  };

  const openEditor = () => {
    resetEditor();
    setChapterDate(selectedDateISO);
    setEditorVisible(true);
  };

  const openEditChapter = (chapter: Chapter) => {
    resetEditor();
    setEditingChapterId(chapter.id);
    setChapterTitle(chapter.title);
    setChapterLocation(chapter.location || '');
    setChapterStory(chapter.story);
    setChapterDate(chapter.trip_date || '');
    setChapterPhotos(chapter.photos);
    setEditorVisible(true);
  };

  const closeEditor = () => {
    if (savingChapter || deletingChapter) return;
    setEditorVisible(false);
    resetEditor();
  };

  const pickPhotos = async () => {
    const remainingSlots =
      MAX_CHAPTER_PHOTOS -
      (chapterPhotos.length - photosToRemove.length) -
      pendingPhotos.length;
    if (remainingSlots <= 0) {
      setEditorFeedback(`You can attach up to ${MAX_CHAPTER_PHOTOS} photos.`);
      return;
    }
    if (pickingPhotos) return;

    setPickingPhotos(true);
    setEditorFeedback('');

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remainingSlots,
        quality: 0.75,
      });

      if (result.canceled) return;

      const acceptedPhotos: PendingPhoto[] = [];
      const rejectedReasons: string[] = [];

      for (const asset of result.assets) {
        const mimeType = getPhotoMimeType(asset);
        const fileSize = asset.fileSize ?? null;

        if (!mimeType) {
          rejectedReasons.push('Choose a JPEG, PNG, WebP, or HEIC image.');
          continue;
        }
        if (fileSize !== null && fileSize > MAX_PHOTO_BYTES) {
          rejectedReasons.push('Each photo must be 6 MB or smaller.');
          continue;
        }

        acceptedPhotos.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          uri: asset.uri,
          mimeType,
        });
      }

      setPendingPhotos((current) => [...current, ...acceptedPhotos]);
      if (rejectedReasons.length > 0) {
        setEditorFeedback([...new Set(rejectedReasons)].join(' '));
      }
    } catch (error) {
      setEditorFeedback(
        error instanceof Error
          ? error.message
          : 'Could not open your photo library. Please try again.'
      );
    } finally {
      setPickingPhotos(false);
    }
  };

  const saveChapter = async () => {
    if (saveInFlight.current || savingChapter) return;

    const title = chapterTitle.trim();
    const story = chapterStory.trim();
    const location = chapterLocation.trim();
    const dateValue = chapterDate.trim();
    const nextTitleError = title ? '' : 'Please enter a title for your chapter.';
    const nextStoryError = story ? '' : 'Please add your story text.';
    const nextDateError =
      dateValue && !isValidDatabaseDate(dateValue)
        ? 'Enter a valid date in YYYY-MM-DD format, or clear the date.'
        : '';

    setChapterTitleError(nextTitleError);
    setChapterStoryError(nextStoryError);
    setChapterDateError(nextDateError);
    setEditorFeedback('');

    if (nextTitleError || nextStoryError || nextDateError) return;

    const activePhotoCount =
      chapterPhotos.length - photosToRemove.length + pendingPhotos.length;
    if (activePhotoCount > MAX_CHAPTER_PHOTOS) {
      setEditorFeedback(`You can attach up to ${MAX_CHAPTER_PHOTOS} photos.`);
      return;
    }

    saveInFlight.current = true;
    setSavingChapter(true);

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error('Sign in again before saving your chapter.');

      const tripDate = dateValue || null;
      const chapterValues = {
        title,
        story,
        location: location || null,
        trip_date: tripDate,
        updated_at: new Date().toISOString(),
      };

      let chapterId = editingChapterId;

      if (chapterId) {
        const { data, error } = await supabase
          .from('travel_chapters')
          .update(chapterValues)
          .eq('id', chapterId)
          .eq('user_id', user.id)
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Your chapter could not be found to update.');
      } else {
        const { data, error } = await supabase
          .from('travel_chapters')
          .insert({
            ...chapterValues,
            user_id: user.id,
          })
          .select('id')
          .single();

        if (error) throw error;
        if (!data || typeof data.id !== 'string') {
          throw new Error('The chapter was not returned after saving.');
        }

        chapterId = data.id;
        setEditingChapterId(chapterId);
      }

      for (const photo of [...photosToRemove]) {
        const { error: storageError } = await supabase.storage
          .from(PHOTO_BUCKET)
          .remove([photo.storage_path]);

        if (storageError) throw storageError;

        const { error: rowError } = await supabase
          .from('travel_chapter_photos')
          .delete()
          .eq('id', photo.id)
          .eq('chapter_id', chapterId)
          .eq('user_id', user.id);

        if (rowError) throw rowError;

        setChapterPhotos((current) =>
          current.filter((item) => item.id !== photo.id)
        );
        setPhotosToRemove((current) =>
          current.filter((item) => item.id !== photo.id)
        );
      }

      for (const photo of [...pendingPhotos]) {
        const storagePath = `${user.id}/${chapterId}/${photo.id}`;
        const fileBuffer = await readPhotoBytes(photo.uri);
        const { error: uploadError } = await supabase.storage
          .from(PHOTO_BUCKET)
          .upload(storagePath, fileBuffer, {
            cacheControl: '3600',
            contentType: photo.mimeType,
            upsert: true,
          });

        if (uploadError) throw uploadError;

        let { data: photoRow, error: photoLookupError } = await supabase
          .from('travel_chapter_photos')
          .select('id, created_at')
          .eq('storage_path', storagePath)
          .eq('chapter_id', chapterId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (photoLookupError) throw photoLookupError;

        if (!photoRow) {
          const { data, error } = await supabase
            .from('travel_chapter_photos')
            .insert({
              chapter_id: chapterId,
              user_id: user.id,
              storage_path: storagePath,
              mime_type: photo.mimeType,
            })
            .select('id, created_at')
            .single();

          if (error) {
            const { data: persistedRow, error: retryLookupError } =
              await supabase
                .from('travel_chapter_photos')
                .select('id, created_at')
                .eq('storage_path', storagePath)
                .eq('chapter_id', chapterId)
                .eq('user_id', user.id)
                .maybeSingle();

            if (retryLookupError) {
              throw new Error(
                `${error.message} Could not verify whether the photo record was saved: ${retryLookupError.message}`
              );
            }
            if (!persistedRow) {
              const { error: cleanupError } = await supabase.storage
                .from(PHOTO_BUCKET)
                .remove([storagePath]);
              throw new Error(
                cleanupError
                  ? `${error.message} Photo cleanup also failed: ${cleanupError.message}`
                  : error.message
              );
            }
            photoRow = persistedRow;
          } else {
            photoRow = data;
          }
        }

        if (!photoRow || typeof photoRow.id !== 'string') {
          throw new Error('The chapter photo was not returned after saving.');
        }

        setChapterPhotos((current) => [
          ...current.filter((item) => item.storage_path !== storagePath),
          {
            id: photoRow.id,
            user_id: user.id,
            chapter_id: chapterId,
            storage_path: storagePath,
            mime_type: photo.mimeType,
            created_at: photoRow.created_at,
            signedUrl: photo.uri,
          },
        ]);
        setPendingPhotos((current) =>
          current.filter((item) => item.id !== photo.id)
        );
      }

      if (tripDate) {
        const [yearText, monthText, dayText] = tripDate.split('-');
        setYear(Number(yearText));
        setMonth(Number(monthText) - 1);
        setSelectedDay(Number(dayText));
      }

      await loadChapters();
      setEditorVisible(false);
      resetEditor();
    } catch (error) {
      setEditorFeedback(
        error instanceof Error
          ? error.message
          : 'Could not save your chapter. Please try again.'
      );
    } finally {
      saveInFlight.current = false;
      setSavingChapter(false);
    }
  };

  const deleteChapter = async (chapterId: string) => {
    if (deleteInFlight.current || deletingChapter) return;

    deleteInFlight.current = true;
    setDeletingChapter(true);
    setEditorFeedback('');

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error('Sign in again before deleting your chapter.');

      const { data: photos, error: photosError } = await supabase
        .from('travel_chapter_photos')
        .select('storage_path')
        .eq('chapter_id', chapterId)
        .eq('user_id', user.id);

      if (photosError) throw photosError;

      if (photos?.length) {
        const { error: storageError } = await supabase.storage
          .from(PHOTO_BUCKET)
          .remove(photos.map((photo) => photo.storage_path));

        if (storageError) throw storageError;
      }

      const { data, error } = await supabase
        .from('travel_chapters')
        .delete()
        .eq('id', chapterId)
        .eq('user_id', user.id)
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error('Your chapter could not be found to delete.');

      setEditorVisible(false);
      resetEditor();
      await loadChapters();
    } catch (error) {
      setEditorFeedback(
        error instanceof Error
          ? error.message
          : 'Could not delete your chapter. Please try again.'
      );
    } finally {
      deleteInFlight.current = false;
      setDeletingChapter(false);
    }
  };

  const confirmDeleteChapter = () => {
    if (!editingChapterId || deletingChapter) return;
    Alert.alert(
      'Delete this chapter?',
      'This permanently deletes the chapter and its attached photos.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void deleteChapter(editingChapterId),
        },
      ]
    );
  };

  const hasMemory = (day: number) =>
    chapters.some(
      (chapter) =>
        chapter.trip_date === toDatabaseDate(year, month, day)
    );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar
        barStyle={mode === 'dark' ? 'light-content' : 'dark-content'}
      />

      {/* Background wave */}
      <View pointerEvents="none" style={styles.backgroundLayer}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 400 850"
          preserveAspectRatio="xMidYMin slice"
        >
          <Path
            d="M0 0 H400 V165 C320 205 270 120 190 160 C105 205 65 145 0 190 Z"
            fill={COLORS.seaMist}
            opacity={0.8}
          />

          <Path
            d="M0 0 H400 V105 C320 145 265 75 190 112 C110 150 55 105 0 145 Z"
            fill={COLORS.teal}
            opacity={0.20}
          />

          <Path
            d="M0 0 H400 V55 C330 85 270 35 200 68 C115 108 65 60 0 95 Z"
            fill={COLORS.coral}
            opacity={0.17}
          />

          <Path
            d="M0 0 H400 V25 C330 50 270 15 205 38 C125 65 55 35 0 60 Z"
            fill={COLORS.gold}
            opacity={0.20}
          />
        </Svg>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={homeRefreshing}
            onRefresh={() => void refreshHome()}
            tintColor={COLORS.teal}
            colors={[COLORS.teal]}
            progressBackgroundColor={COLORS.white}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>TravelConnect</Text>
            <Text style={styles.greeting}>
              Your journey, your story.
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open notifications"
              style={styles.headerIcon}
              onPress={() => router.push('/notifications')}
            >
              <View style={styles.notificationBell}>
                <Ionicons
                  name="notifications-outline"
                  size={22}
                  color={COLORS.teal}
                />
                {hasUnreadNotifications ? (
                  <View style={styles.notificationUnreadDot} />
                ) : null}
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open profile"
              style={styles.headerIcon}
              onPress={() => router.push('/(tabs)/profile')}
            >
              <Ionicons
                name="person-outline"
                size={23}
                color={COLORS.lightCardText}
              />
            </Pressable>
          </View>
        </View>

        {/* My Chapters */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>My Chapters</Text>
            <Text style={styles.sectionSubtitle}>
              Every journey deserves a story.
            </Text>
          </View>

          <Pressable onPress={openEditor} style={styles.addButton}>
            <Ionicons name="add" size={21} color={COLORS.white} />
            <Text style={styles.addButtonText}>Write</Text>
          </Pressable>
        </View>

        <View style={styles.chapterPaper}>
          <View style={styles.paperTopLine} />

          <View style={styles.paperHeadingRow}>
            <View style={styles.paperIcon}>
              <Ionicons
                name="book-outline"
                size={22}
                color={COLORS.deepOcean}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.paperTitle}>
                Your travel journal
              </Text>
              <Text style={styles.paperCaption}>
                A collection of moments that belong to you.
              </Text>
            </View>

            <Ionicons
              name="bookmark-outline"
              size={22}
              color={COLORS.coral}
            />
          </View>

          {chaptersLoading ? (
            <View style={styles.chaptersStatus}>
              <ActivityIndicator size="small" color={COLORS.teal} />
              <Text style={styles.chaptersStatusText}>
                Loading your chapters...
              </Text>
            </View>
          ) : chaptersError ? (
            <View style={styles.emptyChapters}>
              <Text accessibilityRole="alert" style={styles.inlineError}>
                {chaptersError}
              </Text>
              <Pressable onPress={() => void loadChapters()}>
                <Text style={styles.createMemoryLink}>Try again</Text>
              </Pressable>
            </View>
          ) : chapters.length === 0 ? (
            <View style={styles.emptyChapters}>
              <Text style={styles.emptyEmoji}>📖</Text>

              <Text style={styles.emptyTitle}>
                Your story starts here
              </Text>

              <Text style={styles.emptyText}>
                Create your first chapter and save your travel memories.
              </Text>

              <Pressable
                style={styles.outlineButton}
                onPress={openEditor}
              >
                <Text style={styles.outlineButtonText}>
                  Create your first chapter
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.chapterList}>
              {chapters.map((chapter) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit chapter ${chapter.title}`}
                  key={chapter.id}
                  onPress={() => openEditChapter(chapter)}
                  style={styles.chapterItem}
                >
                  <View style={styles.chapterDot} />

                  <View style={{ flex: 1 }}>
                    <Text style={styles.chapterItemTitle}>
                      {chapter.title}
                    </Text>

                    <Text style={styles.chapterMeta}>
                      <Ionicons name="location-outline" size={12} />
                      {' '}{chapter.location || 'Location not added'} ·{' '}
                      {formatDatabaseDate(chapter.trip_date)}
                    </Text>

                    {!!chapter.story && (
                      <Text
                        style={styles.chapterStory}
                        numberOfLines={2}
                      >
                        {chapter.story}
                      </Text>
                    )}
                    {chapter.photos.length > 0 ? (
                      <Text style={styles.chapterPhotoCount}>
                        {chapter.photos.length}{' '}
                        {chapter.photos.length === 1 ? 'photo' : 'photos'}
                      </Text>
                    ) : null}
                  </View>

                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={COLORS.muted}
                  />
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.paperBottom}>
            <Text style={styles.paperBottomText}>
              {chaptersLoading
                ? 'Loading your journal...'
                : chaptersError
                  ? 'Your journal could not be loaded'
                  : `${chapters.length} ${
                      chapters.length === 1 ? 'chapter' : 'chapters'
                    } in your journal`}
            </Text>

            <Text style={styles.paperBottomDecoration}>✦</Text>
          </View>
        </View>

        {/* Calendar */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              Your Travel Calendar
            </Text>
            <Text style={styles.sectionSubtitle}>
              Choose a date to revisit a memory.
            </Text>
          </View>

          <Ionicons
            name="calendar-outline"
            size={23}
            color={COLORS.deepOcean}
          />
        </View>

        <View style={styles.calendarPaper}>
          <View style={styles.calendarTop}>
            <Pressable
              onPress={goToPreviousMonth}
              style={styles.monthArrow}
            >
              <Ionicons
                name="chevron-back"
                size={21}
                color={COLORS.deepOcean}
              />
            </Pressable>

            <View>
              <Text style={styles.monthTitle}>
                {MONTHS[month]}
              </Text>
              <Text style={styles.yearText}>{year}</Text>
            </View>

            <Pressable
              onPress={goToNextMonth}
              style={styles.monthArrow}
            >
              <Ionicons
                name="chevron-forward"
                size={21}
                color={COLORS.deepOcean}
              />
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(
              (day, index) => (
                <Text
                  key={`${day}-${index}`}
                  style={styles.weekDay}
                >
                  {day}
                </Text>
              )
            )}
          </View>

          <View style={styles.calendarGrid}>
            {Array.from({ length: firstDay }).map((_, index) => (
              <View
                key={`blank-${index}`}
                style={styles.calendarCell}
              />
            ))}

            {Array.from({ length: daysInMonth }).map((_, index) => {
              const day = index + 1;
              const isSelected = day === selectedDay;

              const isToday =
                day === today.getDate() &&
                month === today.getMonth() &&
                year === today.getFullYear();

              return (
                <Pressable
                  key={day}
                  onPress={() => setSelectedDay(day)}
                  style={styles.calendarCell}
                >
                  <View
                    style={[
                      styles.dateCircle,
                      isSelected && styles.selectedDateCircle,
                      isToday && !isSelected && styles.todayCircle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dateText,
                        isSelected && styles.selectedDateText,
                        isToday && !isSelected && styles.todayText,
                      ]}
                    >
                      {day}
                    </Text>
                  </View>

                  {hasMemory(day) && (
                    <View style={styles.memoryDot} />
                  )}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.calendarFooter}>
            <View style={styles.legendDot} />
            <Text style={styles.legendText}>
              Days with saved chapters
            </Text>
          </View>
        </View>

        {/* Memories */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>Memories</Text>
            <Text style={styles.sectionSubtitle}>
              {selectedDateText}
            </Text>
          </View>

          <Ionicons
            name="images-outline"
            size={23}
            color={COLORS.deepOcean}
          />
        </View>

        <View style={styles.memoryCard}>
          {chaptersLoading ? (
            <View style={styles.chaptersStatus}>
              <ActivityIndicator size="small" color={COLORS.teal} />
              <Text style={styles.chaptersStatusText}>
                Loading your memories...
              </Text>
            </View>
          ) : chaptersError ? (
            <Text accessibilityRole="alert" style={styles.inlineError}>
              {chaptersError}
            </Text>
          ) : selectedDayChapters.length > 0 ? (
            selectedDayChapters.map((chapter) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit chapter ${chapter.title}`}
                  key={chapter.id}
                  onPress={() => openEditChapter(chapter)}
                  style={styles.memoryItem}
                >
                  <View style={styles.memoryIconBox}>
                    <Ionicons
                      name="book"
                      size={22}
                      color={COLORS.teal}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.memoryTitle}>
                      {chapter.title}
                    </Text>

                    <Text style={styles.memoryLocation}>
                      {chapter.location || 'Location not added'}
                    </Text>

                    {!!chapter.story && (
                      <Text style={styles.memoryStory}>
                        {chapter.story}
                      </Text>
                    )}
                    {chapter.photos.length > 0 ? (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.memoryPhotos}
                      >
                        {chapter.photos.map((photo) => (
                          <Image
                            key={photo.id}
                            source={{ uri: photo.signedUrl }}
                            style={styles.memoryPhoto}
                          />
                        ))}
                      </ScrollView>
                    ) : null}
                  </View>
                </Pressable>
              ))
          ) : (
            <View style={styles.noMemory}>
              <Text style={styles.memoryEmoji}>🌿</Text>

              <Text style={styles.noMemoryTitle}>
                A space for this day&apos;s memories
              </Text>

              <Text style={styles.noMemoryText}>
                No chapters saved on this date yet. Start writing whenever you&apos;re ready.
              </Text>

              <Pressable onPress={openEditor}>
                <Text style={styles.createMemoryLink}>
                  + Add a memory
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Map preview */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              Explore Around You
            </Text>
            <Text style={styles.sectionSubtitle}>
              Discover places and fellow travellers.
            </Text>
          </View>

          <Ionicons
            name="compass-outline"
            size={24}
            color={COLORS.deepOcean}
          />
        </View>

        <Pressable
          style={styles.mapCard}
          onPress={() => router.push('/(tabs)/map')}
        >
          <View style={styles.mapArtwork}>
            <View style={styles.mapRoadOne} />
            <View style={styles.mapRoadTwo} />
            <View style={styles.mapRoadThree} />

            <View style={styles.mapPin}>
              <Ionicons
                name="location"
                size={25}
                color={COLORS.coral}
              />
            </View>

            <View style={styles.mapSmallPin}>
              <Ionicons
                name="location"
                size={18}
                color={COLORS.teal}
              />
            </View>

            <View style={styles.mapLabel}>
              <Ionicons
                name="navigate"
                size={14}
                color={COLORS.lightCardText}
              />

              <Text style={styles.mapLabelText}>
                Explore map
              </Text>
            </View>
          </View>

          <View style={styles.mapBottom}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mapTitle}>
                Your world is waiting
              </Text>

              <Text style={styles.mapDescription}>
                Open the map to explore nearby places.
              </Text>
            </View>

            <View style={styles.mapArrow}>
              <Ionicons
                name="arrow-forward"
                size={20}
                color={COLORS.white}
              />
            </View>
          </View>
        </Pressable>

        {/* Nearby people */}
        <View style={styles.sectionHeader}>
          <View>
            <Text style={styles.sectionTitle}>
              Nearby Travellers
            </Text>

            <Text style={styles.sectionSubtitle}>
              People discovering the world too.
            </Text>
          </View>

          <Ionicons
            name="people-outline"
            size={24}
            color={COLORS.deepOcean}
          />
        </View>

        <View style={styles.peopleList}>
          {peopleLoading ? (
            <View style={styles.peopleStatus}>
              <ActivityIndicator size="small" color={COLORS.teal} />
              <Text style={styles.peopleStatusText}>
                Loading travellers and connection requests...
              </Text>
            </View>
          ) : peopleError ? (
            <View style={styles.peopleEmpty}>
              <Text accessibilityRole="alert" style={styles.peopleStatusText}>
                {peopleError}
              </Text>
              <Pressable
                accessibilityRole="button"
                style={styles.peopleRetryButton}
                onPress={() => void loadPeople()}
              >
                <Text style={styles.peopleRetryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {discoverableProfiles.length === 0 ? (
                <View style={styles.peopleEmpty}>
                  <Text style={styles.peopleEmptyTitle}>
                    No travellers to show yet
                  </Text>
                  <Text style={styles.peopleStatusText}>
                    Travellers who enabled Nearby Discovery will appear here.
                  </Text>
                </View>
              ) : (
                discoverableProfiles.map((person) => {
                  const pendingRequest = connectionRequests.some(
                    (request) =>
                      request.direction === 'outgoing' &&
                      request.other_user_id === person.id
                  );
                  const displayName =
                    person.display_name?.trim() ||
                    person.username?.trim() ||
                    'Traveler';
                  const interests = (person.interests || [])
                    .map((interest) => interest.trim())
                    .filter(Boolean);

                  return (
                    <View key={person.id} style={styles.personCard}>
                      <View style={styles.personAvatar}>
                        <Text style={styles.personAvatarText}>
                          {person.avatar || '🧑🏻‍🚀'}
                        </Text>
                      </View>

                      <View style={styles.personInfo}>
                        <Text style={styles.personName} numberOfLines={1}>
                          {displayName}
                        </Text>
                        {person.username ? (
                          <Text style={styles.personUsername} numberOfLines={1}>
                            @{person.username}
                          </Text>
                        ) : null}
                        <Text style={styles.personBio}>
                          {person.bio?.trim() || 'No bio added.'}
                        </Text>
                        {interests.length > 0 ? (
                          <View style={styles.interestList}>
                            {interests.map((interest, index) => (
                              <View
                                key={`${interest}-${index}`}
                                style={styles.interestTag}
                              >
                                <Text style={styles.interestText}>
                                  {interest}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{
                          disabled: pendingRequest || Boolean(peopleActionId),
                        }}
                        disabled={pendingRequest || Boolean(peopleActionId)}
                        style={[
                          styles.connectButton,
                          pendingRequest && styles.connectButtonPending,
                        ]}
                        onPress={() => void sendConnectionRequest(person)}
                      >
                        {peopleActionId === person.id ? (
                          <ActivityIndicator size="small" color={COLORS.white} />
                        ) : (
                          <Text style={styles.connectText}>
                            {pendingRequest ? 'Pending' : 'Connect'}
                          </Text>
                        )}
                      </Pressable>
                    </View>
                  );
                })
              )}

              <View style={styles.requestSection}>
                <Text style={styles.requestSectionTitle}>
                  Connection requests
                </Text>

                {connectionRequests.length === 0 &&
                acceptedConnections.length === 0 ? (
                  <Text style={styles.peopleStatusText}>
                    No incoming or outgoing requests.
                  </Text>
                ) : null}

                {connectionRequests.map((request) => {
                  const displayName =
                    request.display_name?.trim() ||
                    request.username?.trim() ||
                    'Traveler';

                  return (
                    <View key={request.request_id} style={styles.requestCard}>
                      <View style={styles.requestPerson}>
                        <View style={styles.personAvatar}>
                          <Text style={styles.personAvatarText}>
                            {request.avatar || '🧑🏻‍🚀'}
                          </Text>
                        </View>
                        <View style={styles.personInfo}>
                          <Text style={styles.personName} numberOfLines={1}>
                            {displayName}
                          </Text>
                          {request.username ? (
                            <Text style={styles.personUsername} numberOfLines={1}>
                              @{request.username}
                            </Text>
                          ) : null}
                          <Text style={styles.personBio}>
                            {request.direction === 'incoming'
                              ? 'Wants to connect with you'
                              : 'Connection request sent'}
                          </Text>
                        </View>
                      </View>

                      {request.direction === 'incoming' ? (
                        <View style={styles.requestActions}>
                          <Pressable
                            accessibilityRole="button"
                            disabled={Boolean(peopleActionId)}
                            style={styles.declineButton}
                            onPress={() =>
                              void respondToConnectionRequest(request, false)
                            }
                          >
                            {peopleActionId === `${request.request_id}:decline` ? (
                              <ActivityIndicator
                                size="small"
                                color={COLORS.teal}
                              />
                            ) : (
                              <Text style={styles.declineText}>Decline</Text>
                            )}
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            disabled={Boolean(peopleActionId)}
                            style={styles.acceptButton}
                            onPress={() =>
                              void respondToConnectionRequest(request, true)
                            }
                          >
                            {peopleActionId === `${request.request_id}:accept` ? (
                              <ActivityIndicator
                                size="small"
                                color={COLORS.white}
                              />
                            ) : (
                              <Text style={styles.connectText}>Accept</Text>
                            )}
                          </Pressable>
                        </View>
                      ) : (
                        <View style={styles.outgoingBadge}>
                          <Text style={styles.outgoingBadgeText}>Pending</Text>
                        </View>
                      )}
                    </View>
                  );
                })}

                {acceptedConnections.map((connection) => {
                  const displayName =
                    connection.display_name?.trim() ||
                    connection.username?.trim() ||
                    'Traveler';

                  return (
                    <View
                      key={`accepted-${connection.other_user_id}`}
                      style={styles.requestCard}
                    >
                      <View style={styles.requestPerson}>
                        <View style={styles.personAvatar}>
                          <Text style={styles.personAvatarText}>
                            {connection.avatar || '🧑🏻‍🚀'}
                          </Text>
                        </View>
                        <View style={styles.personInfo}>
                          <Text style={styles.personName} numberOfLines={1}>
                            {displayName}
                          </Text>
                          {connection.username ? (
                            <Text style={styles.personUsername} numberOfLines={1}>
                              @{connection.username}
                            </Text>
                          ) : null}
                          <Text style={styles.personBio}>You&apos;re connected</Text>
                        </View>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        disabled={Boolean(peopleActionId)}
                        style={styles.acceptButton}
                        onPress={() => void openConversation(connection)}
                      >
                        {peopleActionId === connection.other_user_id ? (
                          <ActivityIndicator size="small" color={COLORS.white} />
                        ) : (
                          <Text style={styles.connectText}>Message</Text>
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </View>

        {peopleNotice ? (
          <Text accessibilityRole="alert" style={styles.inlineNotice}>
            {peopleNotice}
          </Text>
        ) : null}

        <View style={styles.bottomMessage}>
          <Text style={styles.bottomMessageText}>
            Different Paths. One Connection.
          </Text>

          <Text style={styles.bottomDecoration}>✦</Text>
        </View>
      </ScrollView>

      {/* Chapter editor */}
      <Modal
        visible={editorVisible}
        animationType="slide"
        transparent
        onRequestClose={closeEditor}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.editorSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.editorTitle}>
                  {editingChapterId ? 'Edit Chapter' : 'Create a Chapter'}
                </Text>

                <Text style={styles.editorSubtitle}>
                  {editingChapterId
                    ? 'Update this memory in your journal.'
                    : 'Give this memory a place in your journal.'}
                </Text>
              </View>

              <Pressable
                disabled={savingChapter || deletingChapter}
                onPress={closeEditor}
                style={styles.closeButton}
              >
                <Ionicons
                  name="close"
                  size={23}
                  color={COLORS.deepOcean}
                />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.editorScroll}
            >
              <View style={styles.editorPaper}>
                <Text style={styles.editorDate}>
                  {chapterDate
                    ? formatDatabaseDate(chapterDate)
                    : 'Undated chapter'}
                </Text>

                <Text style={styles.inputLabel}>
                  Chapter title
                </Text>

                <TextInput
                  style={styles.editorInput}
                  placeholder="Give your memory a title..."
                  placeholderTextColor={COLORS.inputPlaceholder}
                  value={chapterTitle}
                  onChangeText={(value) => {
                    setChapterTitle(value);
                    setChapterTitleError('');
                  }}
                  maxLength={60}
                />
                {chapterTitleError ? (
                    <Text accessibilityRole="alert" style={styles.inlineError}>
                    {chapterTitleError}
                  </Text>
                ) : null}

                <Text style={styles.inputLabel}>
                  Where did it happen?
                </Text>

                <TextInput
                  style={styles.editorInput}
                  placeholder="Add a place..."
                  placeholderTextColor={COLORS.inputPlaceholder}
                  value={chapterLocation}
                  onChangeText={setChapterLocation}
                  maxLength={80}
                />

                <Text style={styles.inputLabel}>Date (optional)</Text>
                <View style={styles.dateInputRow}>
                  <TextInput
                    accessibilityLabel="Optional chapter date"
                    style={[styles.editorInput, styles.dateInput]}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={COLORS.inputPlaceholder}
                    value={chapterDate}
                    onChangeText={(value) => {
                      setChapterDate(value);
                      setChapterDateError('');
                    }}
                    autoCapitalize="none"
                    keyboardType="numbers-and-punctuation"
                    maxLength={10}
                  />
                  {chapterDate ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setChapterDate('');
                        setChapterDateError('');
                      }}
                      style={styles.clearDateButton}
                    >
                      <Text style={styles.clearDateText}>Clear</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Text style={styles.fieldHint}>
                  Use the selected calendar day or clear it for an undated chapter.
                </Text>
                {chapterDateError ? (
                  <Text accessibilityRole="alert" style={styles.inlineError}>
                    {chapterDateError}
                  </Text>
                ) : null}

                <Text style={styles.inputLabel}>
                  Your story
                </Text>

                <TextInput
                  style={styles.storyInput}
                  placeholder="Write about this moment..."
                  placeholderTextColor={COLORS.inputPlaceholder}
                  value={chapterStory}
                  onChangeText={(value) => {
                    setChapterStory(value);
                    setChapterStoryError('');
                  }}
                  multiline
                  textAlignVertical="top"
                  maxLength={1500}
                />
                {chapterStoryError ? (
                  <Text accessibilityRole="alert" style={styles.inlineError}>
                    {chapterStoryError}
                  </Text>
                ) : null}

                <View style={styles.photoSection}>
                  <View style={styles.photoSectionHeader}>
                    <Text style={styles.inputLabel}>Photos (optional)</Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={pickingPhotos || savingChapter}
                      onPress={() => void pickPhotos()}
                      style={styles.addPhotosButton}
                    >
                      {pickingPhotos ? (
                        <ActivityIndicator size="small" color={COLORS.teal} />
                      ) : (
                        <Ionicons
                          name="images-outline"
                          size={17}
                          color={COLORS.teal}
                        />
                      )}
                      <Text style={styles.addPhotosText}>Add Photos</Text>
                    </Pressable>
                  </View>

                  <View style={styles.photoThumbnailRow}>
                    {chapterPhotos
                      .filter(
                        (photo) =>
                          !photosToRemove.some((removed) => removed.id === photo.id)
                      )
                      .map((photo) => (
                        <View key={photo.id} style={styles.photoThumbnailWrap}>
                          <Image
                            source={{ uri: photo.signedUrl }}
                            style={styles.photoThumbnail}
                          />
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Remove attached photo"
                            onPress={() =>
                              setPhotosToRemove((current) => [...current, photo])
                            }
                            style={styles.removePhotoButton}
                          >
                            <Ionicons
                              name="close"
                              size={14}
                              color={COLORS.white}
                            />
                          </Pressable>
                        </View>
                      ))}
                    {pendingPhotos.map((photo) => (
                      <View key={photo.id} style={styles.photoThumbnailWrap}>
                        <Image
                          source={{ uri: photo.uri }}
                          style={styles.photoThumbnail}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Remove selected photo"
                          onPress={() =>
                            setPendingPhotos((current) =>
                              current.filter((item) => item.id !== photo.id)
                            )
                          }
                          style={styles.removePhotoButton}
                        >
                          <Ionicons
                            name="close"
                            size={14}
                            color={COLORS.white}
                          />
                        </Pressable>
                      </View>
                    ))}
                    {chapterPhotos.length === 0 && pendingPhotos.length === 0 ? (
                      <Text style={styles.photoPlaceholderText}>
                        Add up to {MAX_CHAPTER_PHOTOS} private photos.
                      </Text>
                    ) : null}
                  </View>
                  {photosToRemove.length > 0 ? (
                    <Pressable
                      onPress={() => setPhotosToRemove([])}
                      style={styles.undoPhotosButton}
                    >
                      <Text style={styles.clearDateText}>Undo photo removal</Text>
                    </Pressable>
                  ) : null}
                </View>

                <Text style={styles.privateNote}>
                  <Ionicons
                    name="lock-closed-outline"
                    size={13}
                  />
                  {' '}Your journal is private by default.
                </Text>
              </View>

              {editorFeedback ? (
                <Text accessibilityRole="alert" style={styles.inlineError}>
                  {editorFeedback}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                disabled={savingChapter || deletingChapter || pickingPhotos}
                style={[
                  styles.saveButton,
                  (savingChapter || deletingChapter) && styles.actionDisabled,
                ]}
                onPress={() => void saveChapter()}
              >
                {savingChapter ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <Ionicons
                    name="bookmark-outline"
                    size={18}
                    color={COLORS.white}
                  />
                )}
                <Text style={styles.saveButtonText}>
                  {savingChapter
                    ? 'Saving...'
                    : editingChapterId
                      ? 'Save Changes'
                      : 'Save Chapter'}
                </Text>
              </Pressable>

              {editingChapterId ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={savingChapter || deletingChapter}
                  style={[
                    styles.deleteButton,
                    deletingChapter && styles.actionDisabled,
                  ]}
                  onPress={confirmDeleteChapter}
                >
                  {deletingChapter ? (
                    <ActivityIndicator size="small" color={COLORS.coral} />
                  ) : (
                    <Ionicons
                      name="trash-outline"
                      size={17}
                      color={COLORS.coral}
                    />
                  )}
                  <Text style={styles.deleteButtonText}>
                    {deletingChapter ? 'Deleting...' : 'Delete Chapter'}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                disabled={savingChapter || deletingChapter}
                style={styles.cancelButton}
                onPress={closeEditor}
              >
                <Text style={styles.cancelButtonText}>
                  Cancel
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(COLORS: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: COLORS.background,
    },

    backgroundLayer: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      zIndex: 0,
    },

    scrollView: {
      flex: 1,
    },

    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 40,
    },

    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 28,
    },

    brand: {
      fontSize: 25,
      fontWeight: '800',
      color: COLORS.deepOcean,
      letterSpacing: -0.6,
    },

    greeting: {
      fontSize: 13,
      color: COLORS.muted,
      marginTop: 4,
    },

    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    headerIcon: {
      width: 43,
      height: 43,
      borderRadius: 22,
      backgroundColor: COLORS.white,
      borderWidth: 1,
      borderColor: COLORS.border,
      justifyContent: 'center',
      alignItems: 'center',
    },

    notificationBell: {
      position: 'relative',
      width: 22,
      height: 22,
      justifyContent: 'center',
      alignItems: 'center',
    },

    notificationUnreadDot: {
      position: 'absolute',
      top: -1,
      right: -2,
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: '#E53935',
      borderWidth: 1,
      borderColor: COLORS.white,
    },

    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 23,
      marginBottom: 13,
    },

    sectionTitle: {
      fontSize: 19,
      fontWeight: '800',
      color: COLORS.deepOcean,
    },

    sectionSubtitle: {
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 4,
    },

    addButton: {
      backgroundColor: COLORS.teal,
      borderRadius: 22,
      paddingHorizontal: 15,
      paddingVertical: 9,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },

    addButtonText: {
      color: COLORS.white,
      fontSize: 13,
      fontWeight: '700',
    },

    chapterPaper: {
      backgroundColor: COLORS.paper,
      borderRadius: 8,
      padding: 19,
      borderWidth: 1,
      borderColor: COLORS.paperLine,
      elevation: 3,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.10,
      shadowRadius: 8,
    },

    paperTopLine: {
      height: 3,
      backgroundColor: COLORS.gold,
      borderRadius: 4,
      marginBottom: 17,
      width: '35%',
    },

    paperHeadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },

    paperIcon: {
      width: 43,
      height: 43,
      borderRadius: 12,
      backgroundColor: COLORS.seaMist,
      alignItems: 'center',
      justifyContent: 'center',
    },

    paperTitle: {
      fontSize: 16,
      fontWeight: '800',
      color: COLORS.deepOcean,
    },

    paperCaption: {
      fontSize: 11,
      color: COLORS.muted,
      marginTop: 4,
    },

    emptyChapters: {
      alignItems: 'center',
      paddingVertical: 25,
    },

    chaptersStatus: {
      minHeight: 95,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
    },

    chaptersStatusText: {
      color: COLORS.muted,
      fontSize: 12,
    },

    emptyEmoji: {
      fontSize: 32,
      marginBottom: 9,
    },

    emptyTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: COLORS.deepOcean,
    },

    emptyText: {
      color: COLORS.muted,
      fontSize: 12,
      textAlign: 'center',
      lineHeight: 19,
      marginTop: 6,
      maxWidth: 240,
    },

    outlineButton: {
      borderWidth: 1,
      borderColor: COLORS.teal,
      paddingHorizontal: 15,
      paddingVertical: 10,
      borderRadius: 20,
      marginTop: 14,
    },

    outlineButtonText: {
      color: COLORS.teal,
      fontWeight: '700',
      fontSize: 12,
    },

    chapterList: {
      marginTop: 18,
    },

    chapterItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 13,
      borderTopWidth: 1,
      borderTopColor: COLORS.paperLine,
      gap: 10,
    },

    chapterDot: {
      width: 8,
      height: 8,
      borderRadius: 5,
      backgroundColor: COLORS.coral,
    },

    chapterItemTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: COLORS.deepOcean,
    },

    chapterMeta: {
      color: COLORS.muted,
      fontSize: 11,
      marginTop: 4,
    },

    chapterStory: {
      color: COLORS.muted,
      fontSize: 12,
      marginTop: 5,
      lineHeight: 17,
    },

    chapterPhotoCount: {
      color: COLORS.teal,
      fontSize: 10,
      fontWeight: '700',
      marginTop: 5,
    },

    paperBottom: {
      borderTopWidth: 1,
      borderTopColor: COLORS.paperLine,
      marginTop: 8,
      paddingTop: 12,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },

    paperBottomText: {
      fontSize: 11,
      color: COLORS.muted,
    },

    paperBottomDecoration: {
      color: COLORS.gold,
    },

    calendarPaper: {
      backgroundColor: COLORS.paper,
      borderRadius: 9,
      padding: 17,
      borderWidth: 1,
      borderColor: COLORS.paperLine,
      elevation: 2,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.08,
      shadowRadius: 7,
    },

    calendarTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 20,
    },

    monthArrow: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: COLORS.seaMist,
      alignItems: 'center',
      justifyContent: 'center',
    },

    monthTitle: {
      textAlign: 'center',
      fontSize: 19,
      fontWeight: '800',
      color: COLORS.deepOcean,
    },

    yearText: {
      textAlign: 'center',
      fontSize: 12,
      color: COLORS.muted,
      marginTop: 2,
    },

    weekRow: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      marginBottom: 9,
    },

    weekDay: {
      width: '14.28%',
      textAlign: 'center',
      fontSize: 12,
      fontWeight: '800',
      color: COLORS.muted,
    },

    calendarGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },

    calendarCell: {
      width: '14.28%',
      height: 43,
      alignItems: 'center',
      justifyContent: 'center',
    },

    dateCircle: {
      width: 34,
      height: 34,
      borderRadius: 18,
      justifyContent: 'center',
      alignItems: 'center',
    },

    selectedDateCircle: {
      backgroundColor: COLORS.teal,
    },

    todayCircle: {
      borderWidth: 1.5,
      borderColor: COLORS.coral,
    },

    dateText: {
      color: COLORS.charcoal,
      fontSize: 12,
      fontWeight: '500',
    },

    selectedDateText: {
      color: COLORS.white,
      fontWeight: '800',
    },

    todayText: {
      color: COLORS.coral,
      fontWeight: '800',
    },

    memoryDot: {
      position: 'absolute',
      bottom: 1,
      width: 5,
      height: 5,
      borderRadius: 3,
      backgroundColor: COLORS.coral,
    },

    calendarFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 13,
      gap: 7,
    },

    legendDot: {
      width: 7,
      height: 7,
      borderRadius: 5,
      backgroundColor: COLORS.coral,
    },

    legendText: {
      fontSize: 10,
      color: COLORS.muted,
    },

    // White memory card
    memoryCard: {
      backgroundColor: COLORS.white,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 17,
    },

    noMemory: {
      alignItems: 'center',
      paddingVertical: 16,
    },

    memoryEmoji: {
      fontSize: 30,
      marginBottom: 9,
    },

    noMemoryTitle: {
      color: COLORS.lightCardText,
      fontSize: 14,
      fontWeight: '700',
    },

    noMemoryText: {
      color: COLORS.lightCardMuted,
      fontSize: 12,
      textAlign: 'center',
      lineHeight: 18,
      marginTop: 6,
      maxWidth: 250,
    },

    createMemoryLink: {
      color: COLORS.teal,
      fontWeight: '800',
      fontSize: 12,
      marginTop: 13,
    },

    memoryItem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
    },

    memoryIconBox: {
      width: 42,
      height: 42,
      borderRadius: 11,
      backgroundColor: COLORS.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },

    memoryTitle: {
      color: COLORS.lightCardText,
      fontSize: 14,
      fontWeight: '800',
    },

    memoryLocation: {
      color: COLORS.lightCardMuted,
      fontSize: 11,
      marginTop: 4,
    },

    memoryStory: {
      color: COLORS.charcoal,
      fontSize: 12,
      marginTop: 7,
      lineHeight: 18,
    },

    memoryPhotos: {
      gap: 8,
      marginTop: 10,
    },

    memoryPhoto: {
      width: 72,
      height: 72,
      borderRadius: 9,
      backgroundColor: COLORS.seaMist,
    },

    // Map card
    mapCard: {
      backgroundColor: COLORS.white,
      borderRadius: 13,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: COLORS.border,
    },

    mapArtwork: {
      height: 145,
      backgroundColor: COLORS.mapBackground,
      overflow: 'hidden',
      justifyContent: 'center',
      alignItems: 'center',
    },

    mapRoadOne: {
      position: 'absolute',
      width: '120%',
      height: 17,
      backgroundColor: COLORS.mapRoad,
      transform: [{ rotate: '-17deg' }],
    },

    mapRoadTwo: {
      position: 'absolute',
      width: '110%',
      height: 13,
      backgroundColor: COLORS.mapRoad,
      transform: [{ rotate: '34deg' }],
    },

    mapRoadThree: {
      position: 'absolute',
      width: '100%',
      height: 9,
      backgroundColor: COLORS.mapRoad,
      transform: [{ rotate: '75deg' }],
    },

    mapPin: {
      position: 'absolute',
      top: 35,
      left: '48%',
    },

    mapSmallPin: {
      position: 'absolute',
      top: 78,
      left: '23%',
    },

    mapLabel: {
      position: 'absolute',
      right: 12,
      bottom: 11,
      backgroundColor: COLORS.white,
      borderRadius: 18,
      paddingHorizontal: 11,
      paddingVertical: 7,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },

    mapLabelText: {
      color: COLORS.lightCardText,
      fontSize: 11,
      fontWeight: '700',
    },

    mapBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 15,
    },

    mapTitle: {
      color: COLORS.lightCardText,
      fontSize: 15,
      fontWeight: '800',
    },

    mapDescription: {
      color: COLORS.lightCardMuted,
      fontSize: 11,
      marginTop: 4,
    },

    mapArrow: {
      width: 37,
      height: 37,
      borderRadius: 20,
      backgroundColor: COLORS.teal,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Nearby people
    peopleList: {
      gap: 11,
    },

    peopleStatus: {
      minHeight: 90,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      paddingHorizontal: 14,
    },

    peopleStatusText: {
      color: COLORS.lightCardMuted,
      fontSize: 12,
      lineHeight: 18,
    },

    peopleEmpty: {
      alignItems: 'center',
      backgroundColor: COLORS.white,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 18,
      paddingVertical: 20,
    },

    peopleEmptyTitle: {
      color: COLORS.lightCardText,
      fontSize: 14,
      fontWeight: '800',
      marginBottom: 5,
    },

    peopleRetryButton: {
      marginTop: 12,
      paddingHorizontal: 15,
      paddingVertical: 9,
      borderRadius: 18,
      backgroundColor: COLORS.teal,
    },

    peopleRetryText: {
      color: COLORS.white,
      fontSize: 11,
      fontWeight: '700',
    },

    personCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: COLORS.white,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 12,
      gap: 11,
    },

    personAvatar: {
      width: 49,
      height: 49,
      borderRadius: 25,
      backgroundColor: COLORS.seaMist,
      alignItems: 'center',
      justifyContent: 'center',
    },

    personAvatarText: {
      fontSize: 25,
    },

    personInfo: {
      flex: 1,
      minWidth: 0,
    },

    personName: {
      color: COLORS.lightCardText,
      fontSize: 13,
      fontWeight: '800',
    },

    personUsername: {
      color: COLORS.lightCardMuted,
      fontSize: 10,
      marginTop: 3,
    },

    personBio: {
      color: COLORS.lightCardMuted,
      fontSize: 11,
      lineHeight: 16,
      marginTop: 5,
    },

    interestList: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 5,
      marginTop: 3,
    },

    interestTag: {
      backgroundColor: COLORS.seaMist,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
    },

    interestText: {
      color: COLORS.deepOcean,
      fontSize: 9,
      fontWeight: '700',
    },

    connectButton: {
      backgroundColor: COLORS.deepOcean,
      minWidth: 78,
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 9,
      borderRadius: 18,
    },

    connectButtonPending: {
      backgroundColor: COLORS.muted,
    },

    connectText: {
      color: COLORS.white,
      fontSize: 10,
      fontWeight: '700',
    },

    requestSection: {
      gap: 10,
      marginTop: 9,
    },

    requestSectionTitle: {
      color: COLORS.deepOcean,
      fontSize: 15,
      fontWeight: '800',
    },

    requestCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: COLORS.white,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 12,
      gap: 10,
    },

    requestPerson: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },

    requestActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },

    declineButton: {
      minWidth: 62,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 9,
      paddingVertical: 8,
      borderRadius: 18,
    },

    declineText: {
      color: COLORS.lightCardMuted,
      fontSize: 10,
      fontWeight: '700',
    },

    acceptButton: {
      minWidth: 72,
      alignItems: 'center',
      backgroundColor: COLORS.deepOcean,
      paddingHorizontal: 10,
      paddingVertical: 9,
      borderRadius: 18,
    },

    outgoingBadge: {
      backgroundColor: COLORS.seaMist,
      paddingHorizontal: 9,
      paddingVertical: 7,
      borderRadius: 14,
    },

    outgoingBadgeText: {
      color: COLORS.deepOcean,
      fontSize: 10,
      fontWeight: '700',
    },

    bottomMessage: {
      alignItems: 'center',
      marginTop: 28,
    },

    bottomMessageText: {
      fontSize: 12,
      color: COLORS.muted,
      fontWeight: '600',
      letterSpacing: 0.3,
    },

    bottomDecoration: {
      color: COLORS.gold,
      fontSize: 17,
      marginTop: 5,
    },

    // Chapter editor
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(4, 34, 36, 0.55)',
      justifyContent: 'flex-end',
    },

    editorSheet: {
      backgroundColor: COLORS.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      paddingTop: 21,
      paddingHorizontal: 19,
      paddingBottom: 20,
      maxHeight: '92%',
    },

    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 17,
    },

    editorTitle: {
      fontSize: 21,
      color: COLORS.deepOcean,
      fontWeight: '800',
    },

    editorSubtitle: {
      fontSize: 11,
      color: COLORS.muted,
      marginTop: 4,
    },

    closeButton: {
      width: 37,
      height: 37,
      borderRadius: 20,
      backgroundColor: COLORS.seaMist,
      justifyContent: 'center',
      alignItems: 'center',
    },

    editorScroll: {
      paddingBottom: 15,
    },

    editorPaper: {
      backgroundColor: COLORS.paper,
      borderWidth: 1,
      borderColor: COLORS.paperLine,
      borderRadius: 9,
      padding: 18,
    },

    editorDate: {
      color: COLORS.coral,
      fontSize: 12,
      fontWeight: '800',
      marginBottom: 19,
    },

    dateInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },

    dateInput: {
      flex: 1,
    },

    clearDateButton: {
      paddingHorizontal: 10,
      paddingVertical: 8,
    },

    clearDateText: {
      color: COLORS.teal,
      fontSize: 11,
      fontWeight: '700',
    },

    fieldHint: {
      color: COLORS.muted,
      fontSize: 10,
      lineHeight: 15,
      marginTop: 5,
    },

    inputLabel: {
      color: COLORS.deepOcean,
      fontSize: 12,
      fontWeight: '800',
      marginBottom: 7,
      marginTop: 12,
    },

    inlineError: {
      color: COLORS.coral,
      fontSize: 12,
      marginTop: 6,
    },

    inlineNotice: {
      color: COLORS.teal,
      fontSize: 12,
      lineHeight: 18,
      marginTop: 8,
    },

    editorInput: {
      borderBottomWidth: 1,
      borderBottomColor: COLORS.paperLine,
      paddingVertical: 10,
      fontSize: 14,
      color: COLORS.charcoal,
    },

    storyInput: {
      minHeight: 115,
      borderWidth: 1,
      borderColor: COLORS.paperLine,
      borderRadius: 8,
      padding: 11,
      fontSize: 13,
      color: COLORS.charcoal,
      marginTop: 2,
    },

    photoSection: {
      marginTop: 13,
    },

    photoSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    addPhotosButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 18,
      backgroundColor: COLORS.seaMist,
    },

    addPhotosText: {
      color: COLORS.teal,
      fontSize: 11,
      fontWeight: '700',
    },

    photoThumbnailRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 9,
      marginTop: 9,
    },

    photoThumbnailWrap: {
      position: 'relative',
    },

    photoThumbnail: {
      width: 66,
      height: 66,
      borderRadius: 8,
      backgroundColor: COLORS.seaMist,
    },

    removePhotoButton: {
      position: 'absolute',
      top: -5,
      right: -5,
      width: 21,
      height: 21,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: COLORS.coral,
    },

    undoPhotosButton: {
      alignSelf: 'flex-start',
      marginTop: 8,
    },

    photoPlaceholderText: {
      fontSize: 11,
      color: COLORS.muted,
    },

    privateNote: {
      color: COLORS.muted,
      fontSize: 11,
      marginTop: 16,
    },

    saveButton: {
      backgroundColor: COLORS.teal,
      padding: 15,
      borderRadius: 25,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 17,
    },

    saveButtonText: {
      color: COLORS.white,
      fontWeight: '800',
      fontSize: 14,
    },

    actionDisabled: {
      opacity: 0.65,
    },

    deleteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      padding: 13,
      marginTop: 5,
      borderRadius: 23,
      borderWidth: 1,
      borderColor: COLORS.coral,
    },

    deleteButtonText: {
      color: COLORS.coral,
      fontWeight: '800',
      fontSize: 13,
    },

    cancelButton: {
      alignItems: 'center',
      padding: 12,
      marginTop: 3,
    },

    cancelButtonText: {
      color: COLORS.muted,
      fontWeight: '700',
      fontSize: 13,
    },
  });
}
