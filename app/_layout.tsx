import { QueryClientProvider } from "@tanstack/react-query";
import { Observe, ObserveRoot, useObserve } from "expo-observe";
import { router, Stack, useNavigationContainerRef } from "expo-router";
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider,
} from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import "../global.css";
// Registers the cloud backup background task handler (global scope).
import "@/tasks/cloud-backup-background-task";

import { MoveBackupsModal } from "@/components/cloud-backup/move-backups-modal";
import { MoveBackupsScreen } from "@/components/cloud-backup/move-backups-screen";
import { BackupNoticeScreen } from "@/components/onboarding/backup-notice-screen";
import { OnboardingScreen } from "@/components/onboarding/onboarding-screen";
import { RestoreOverlay } from "@/components/cloud-backup/restore-overlay";
import { LockScreen } from "@/components/security/lock-screen";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { ToastHost } from "@/components/ui/toast";
import { UpdateScreen } from "@/components/update-screen";
import { useAutoCloudBackup } from "@/hooks/use-auto-cloud-backup";
import { useInAppUpdates } from "@/hooks/use-in-app-updates";
import { queryClient } from "@/hooks/use-query-client";
import { useShareIntentHandler } from "@/hooks/use-share-intent-handler";
import { useWidgetSync } from "@/hooks/use-widget-sync";
import { resumePendingRestore } from "@/services/backup/post-restore";
import { trackInstallation } from "@/services/installation-tracker";
import { backupNoticeStorage } from "@/storage/backup-notice";
import { onboardingStorage } from "@/storage/onboarding";
import { serverMigrationStorage } from "@/storage/server-migration";
import { useAuthStore } from "@/store/auth-store";
import { useConfirmStore } from "@/store/confirm-store";
import { useSecurityStore } from "@/store/security-store";
import { useServerMigrationStore } from "@/store/server-migration-store";
import { useSettingsStore } from "@/store/settings-store";
import { logError } from "@/utils/logger";
import { sentryPrivacyOptions } from "@/utils/sentry-privacy";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import * as Sentry from "@sentry/react-native";
import { isRunningInExpoGo } from "expo";
import { ShareIntentProvider } from "expo-share-intent";
import { colorScheme, useColorScheme } from "nativewind";

import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  View,
} from "react-native";

const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: !isRunningInExpoGo(),
});

// Observe attaches route params to navigation metrics. Keep user data out: add
// any new param that carries it here.
const OBSERVE_FILTERED_PARAMS = [
  "amount",
  "note",
  "date",
  "type",
  "paymentMode",
  "accountId",
  "categoryId",
  "tagIds",
  "bank",
  "fileUri",
  "value",
];

Observe.configure({
  integrations: {
    "expo-router": { filteredParams: OBSERVE_FILTERED_PARAMS },
  },
});

Sentry.init({
  dsn: "https://60311b20b7888ddc2048ae7881323d91@o4505251515465728.ingest.us.sentry.io/4510549092401152",

  ...sentryPrivacyOptions,

  // Keep dev console usable: Session Replay + native debug logging are very noisy locally.
  replaysSessionSampleRate: __DEV__ ? 0 : 0.1,
  replaysOnErrorSampleRate: __DEV__ ? 0 : 1,
  integrations: __DEV__
    ? []
    : [
        // Replays must never show amounts, notes or receipt images.
        Sentry.mobileReplayIntegration({
          maskAllText: true,
          maskAllImages: true,
          maskAllVectors: true,
        }),
      ],
  enableNativeFramesTracking: !__DEV__ && !isRunningInExpoGo(),
  tracesSampleRate: __DEV__ ? 0 : 1.0,

  debug: false,
});

export const unstable_settings = {
  anchor: "(tabs)",
};

function RootLayout() {
  const { markInteractive } = useObserve();
  const nativeWindColorScheme = useColorScheme();
  const { loadSettings, settings } = useSettingsStore();
  const { isLockEnabled, isAuthenticated, setAuthenticated } =
    useSecurityStore();
  const [isReady, setIsReady] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showBackupNotice, setShowBackupNotice] = useState(false);
  const [showMoveBackups, setShowMoveBackups] = useState(false);
  const [themeSynced, setThemeSynced] = useState(false);
  const [showUpdateScreen, setShowUpdateScreen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [hasDismissedUpdate, setHasDismissedUpdate] = useState(false);
  const [appState, setAppState] = useState<AppStateStatus>(() => {
    try {
      return AppState.currentState || "active";
    } catch {
      return "active";
    }
  });

  const ref = useNavigationContainerRef();

  // Sync widget data (only when app is ready and not showing onboarding)
  useWidgetSync();

  // Daily automatic cloud backup (background + foreground catch-up)
  useAutoCloudBackup();

  // Handle update available callback
  const handleUpdateAvailable = useCallback(() => {
    // Only show update screen if user hasn't dismissed it in this session
    if (!hasDismissedUpdate) {
      setShowUpdateScreen(true);
    }
  }, [hasDismissedUpdate]);

  // Initialize in-app updates (only checks after app is ready and onboarding complete)
  // Don't auto-check if update screen is shown or if user has dismissed it
  const { startUpdate } = useInAppUpdates({
    autoCheck:
      isReady &&
      !showOnboarding &&
      !showBackupNotice &&
      !showMoveBackups &&
      !showUpdateScreen &&
      !hasDismissedUpdate,
    daysBeforePrompt: 0, // Show updates immediately when available
    immediateUpdate: false,
    onUpdateAvailable: handleUpdateAvailable,
  });

  // Handle update button press
  const handleUpdate = useCallback(async () => {
    try {
      setIsUpdating(true);
      await startUpdate(false);
      // Note: startUpdate will handle the update flow
    } catch (error) {
      logError("Failed to start update:", error);
      setIsUpdating(false);
    }
  }, [startUpdate]);

  // Handle cancel button press
  const handleCancelUpdate = useCallback(() => {
    setShowUpdateScreen(false);
    setIsUpdating(false);
    setHasDismissedUpdate(true); // Mark as dismissed to prevent re-showing
  }, []);

  useEffect(() => {
    const initializeApp = async () => {
      try {
        // Look for a saved server login before the session check can drop it
        serverMigrationStorage.detect();
        useServerMigrationStore.getState().refresh();

        // Initialize auth (just sets up listener, doesn't check session)
        const { initialize: initializeAuth, checkSession } =
          useAuthStore.getState();
        initializeAuth();

        // Check session only if network is available (runs in background)
        checkSession(true).catch((error) => {
          logError("Session check error (non-blocking):", error);
        });

        // Track installation (non-blocking, runs in background)
        trackInstallation().catch((error) => {
          logError("Installation tracking error (non-blocking):", error);
        });

        // Load settings first
        await loadSettings();

        // Finish follow-up work if the app was closed right after a restore
        resumePendingRestore().catch((error) => {
          logError("Could not resume restore (non-blocking):", error);
        });

        // Get the latest settings after load
        const { settings: loadedSettings } = useSettingsStore.getState();

        // Sync stored theme with NativeWind BEFORE rendering
        if (loadedSettings.theme && loadedSettings.theme !== "auto") {
          colorScheme.set(loadedSettings.theme);
        } else {
          // Reset to system preference
          colorScheme.set("system");
        }

        // Mark theme as synced
        setThemeSynced(true);

        // Then check onboarding
        const completed = onboardingStorage.isCompleted();
        setShowOnboarding(!completed);
        // A new install never saw the old backup, so there is no change to tell it about.
        if (!completed) {
          backupNoticeStorage.setSeen();
        }
        // Asked on every launch until the move is done. It replaces the notice.
        const moveBackups = completed && serverMigrationStorage.isPending();
        setShowMoveBackups(moveBackups);
        setShowBackupNotice(completed && !moveBackups && !backupNoticeStorage.isSeen());
      } catch (error) {
        logError("Error initializing app:", error);
        setThemeSynced(true); // Still mark as synced even on error
      } finally {
        // Mark as ready regardless of errors
        setIsReady(true);
      }
    };

    initializeApp();

    // Cleanup deep link listener
    return () => {
      // Note: Linking.removeEventListener is deprecated, but we keep the subscription
      // The subscription will be cleaned up when component unmounts
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync theme when settings change
  useEffect(() => {
    if (settings.theme && settings.theme !== "auto") {
      colorScheme.set(settings.theme);
    } else {
      colorScheme.set("system");
    }
  }, [settings.theme]);

  // Handle app state changes - reset authentication when app goes to background
  useEffect(() => {
    // Initialize app state safely
    try {
      const currentState = AppState.currentState;
      if (currentState) {
        setAppState(currentState);
      }
    } catch (error) {
      logError("Error getting initial app state:", error);
    }

    const subscription = AppState.addEventListener(
      "change",
      (nextAppState: AppStateStatus) => {
        try {
          setAppState(nextAppState);

          if (isLockEnabled) {
            // Only reset authentication when app goes to background (not inactive)
            // Inactive state shows splash overlay, background state requires re-authentication
            if (nextAppState === "background") {
              setAuthenticated(false);
              // A pending confirmation must not be usable over the lock screen
              useConfirmStore.getState().clear();
            }
          }
        } catch (error) {
          logError("Error handling app state change:", error);
        }
      },
    );

    return () => {
      try {
        subscription.remove();
      } catch (error) {
        logError("Error removing app state listener:", error);
      }
    };
  }, [isLockEnabled, setAuthenticated]);

  useEffect(() => {
    if (ref) {
      navigationIntegration.registerNavigationContainer(ref);
    }
  }, [ref]);

  // EAS Observe: mark each startup entry surface interactive (onboarding, lock, update, main).
  useEffect(() => {
    if (!isReady || !themeSynced) {
      return;
    }

    if (showOnboarding || showBackupNotice || showMoveBackups || showUpdateScreen) {
      markInteractive();
      return;
    }

    if (isLockEnabled && !isAuthenticated && appState === "active") {
      markInteractive();
      return;
    }

    if (!isLockEnabled || isAuthenticated) {
      markInteractive();
    }
  }, [
    isReady,
    themeSynced,
    showOnboarding,
    showBackupNotice,
    showMoveBackups,
    showUpdateScreen,
    isLockEnabled,
    isAuthenticated,
    appState,
    markInteractive,
  ]);

  // Whether every blocking gate has cleared (mirrors the render gates below):
  //   - app finished initializing (isReady) and theme is synced
  //   - security lock screen is not being shown
  //   - the update screen is not being shown
  //   - onboarding is complete
  // A shared image is only routed into the app once this is true.
  const isLockScreenActive =
    isReady &&
    themeSynced &&
    isLockEnabled &&
    !isAuthenticated &&
    appState === "active";
  const isUnblocked =
    isReady &&
    themeSynced &&
    !isLockScreenActive &&
    !showUpdateScreen &&
    !showBackupNotice &&
    !showMoveBackups &&
    !showOnboarding;

  // Handle images shared into the app via the OS share sheet. Buffers the
  // shared image until the app is unblocked, then navigates to add-expense.
  useShareIntentHandler(isUnblocked);

  const closeBackupNotice = (setUpDrive: boolean) => {
    backupNoticeStorage.setSeen();
    setShowBackupNotice(false);
    if (setUpDrive) {
      // Opens Settings once the notice that was covering the app has gone
      setTimeout(() => {
        router.push({
          pathname: "/(tabs)/settings",
          params: { focusAccount: "drive" },
        });
      }, 100);
    }
  };

  const closeMoveBackups = () => {
    backupNoticeStorage.setSeen();
    useServerMigrationStore.getState().close();
    setShowMoveBackups(false);
  };

  const handleOnboardingComplete = () => {
    onboardingStorage.setCompleted();
    setShowOnboarding(false);
  };

  // Show loading spinner while initializing or syncing theme
  if (!isReady || !themeSynced) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: "#FFFFFF",
        }}
      >
        <ActivityIndicator size="large" color="#3B82F6" />
      </View>
    );
  }

  // Show lock screen if security is enabled and user is not authenticated
  // This should be shown BEFORE update screen and onboarding
  // Only show lock screen when app is active (not when inactive/background)
  // Also ensure app is ready to prevent crashes during initialization
  if (
    isReady &&
    themeSynced &&
    isLockEnabled &&
    !isAuthenticated &&
    appState === "active"
  ) {
    return (
      <LockScreen
        onUnlock={() => {
          // Authentication successful, continue with app flow
          setAuthenticated(true);
        }}
      />
    );
  }

  // Show update screen if update is available (only after authentication)
  if (showUpdateScreen) {
    return (
      <UpdateScreen
        onUpdate={handleUpdate}
        onCancel={handleCancelUpdate}
        isUpdating={isUpdating}
      />
    );
  }

  // People still signed in to the old server are asked to move their backups
  if (showMoveBackups) {
    return <MoveBackupsScreen onClose={closeMoveBackups} />;
  }

  // Tell people who updated, once, that cloud backup moved
  if (showBackupNotice) {
    return (
      <BackupNoticeScreen
        onSetUpDrive={() => closeBackupNotice(true)}
        onClose={() => closeBackupNotice(false)}
      />
    );
  }

  // Show onboarding if not completed (only after authentication)
  if (showOnboarding) {
    return (
      <>
        <OnboardingScreen onComplete={handleOnboardingComplete} />
        <MoveBackupsModal />
      </>
    );
  }

  // Determine theme: use stored settings if available, otherwise use NativeWind's colorScheme
  const effectiveTheme =
    settings.theme && settings.theme !== "auto"
      ? settings.theme
      : nativeWindColorScheme.colorScheme === "dark"
        ? "dark"
        : "light";

  const normalizedColorScheme = (
    effectiveTheme === "dark" ? "dark" : "light"
  ) as "light" | "dark";

  return (
    <View
      style={{ flex: 1 }}
      className={normalizedColorScheme === "dark" ? "dark" : ""}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <QueryClientProvider client={queryClient}>
          <BottomSheetModalProvider>
            <ThemeProvider
              value={
                normalizedColorScheme === "dark" ? DarkTheme : DefaultTheme
              }
            >
              <Stack>
                <Stack.Screen
                  name="(tabs)"
                  options={{ headerShown: false }}
                />
                {/* Split Orb screens draw their own coloured header. */}
                {["groups/[id]", "groups/edit", "groups/expense", "groups/sync", "groups/share"].map((name) => (
                  <Stack.Screen key={name} name={name} options={{ headerShown: false }} />
                ))}
                <Stack.Screen
                  name="modal"
                  options={{ presentation: "modal", title: "Modal" }}
                />
              </Stack>
              <StatusBar
                style={normalizedColorScheme === "dark" ? "light" : "dark"}
              />
              <MoveBackupsModal />
            </ThemeProvider>
          </BottomSheetModalProvider>
        </QueryClientProvider>
      </GestureHandlerRootView>
    </View>
  );
}

// Wrap the root with ShareIntentProvider so `useShareIntentContext` is
// available inside RootLayout. `resetOnBackground` is disabled so a share
// intent that arrives while the app is behind a blocking gate (onboarding /
// lock / update) isn't dropped when the user briefly backgrounds the app.
function RootLayoutWithShareIntent() {
  return (
    <ShareIntentProvider
      options={{
        debug: __DEV__,
        resetOnBackground: false,
      }}
    >
      <View style={{ flex: 1 }}>
        <RootLayout />
        <RestoreOverlay />
        {/* Outside RootLayout so they also work during onboarding and the lock screen */}
        <ConfirmDialogHost />
        <ToastHost />
      </View>
    </ShareIntentProvider>
  );
}

export default ObserveRoot.wrap(Sentry.wrap(RootLayoutWithShareIntent));
