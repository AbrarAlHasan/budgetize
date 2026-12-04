import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useState } from "react";
import { BackHandler } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { DriveRestoreStep } from "@/components/onboarding/drive-restore-step";
import { RestoreStep, type RestoreSource } from "@/components/onboarding/restore-step";
import { useOnboardingTheme } from "@/components/onboarding/theme";
import { WelcomeStep } from "@/components/onboarding/welcome-step";
import { loadBackupFile, pickBackupUri } from "@/services/backup/source";
import { useDriveStore } from "@/store/drive-store";
import { useNotificationStore } from "@/store/notification-store";
import { useSettingsStore } from "@/store/settings-store";
import { logError } from "@/utils/logger";
import { restoreWithPrompts } from "@/utils/restore-flow";
import { seedDefaultCategoriesAndTags } from "@/utils/seed-defaults";
import { toast } from "@/store/toast-store";

interface OnboardingScreenProps {
  onComplete: () => void;
}

type Step = "welcome" | "restore" | "drive";

// QueryClient is not available here: onboarding renders before its provider.
export function OnboardingScreen({ onComplete }: OnboardingScreenProps) {
  const theme = useOnboardingTheme();
  const [step, setStep] = useState<Step>("welcome");
  const [isStarting, setIsStarting] = useState(false);
  const [busySource, setBusySource] = useState<RestoreSource | null>(null);

  const goBack = useCallback(() => {
    setStep((current) => (current === "drive" ? "restore" : "welcome"));
  }, []);

  useEffect(() => {
    if (step === "welcome") {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [step, goBack]);

  /** Adds the default categories and tags, then leaves onboarding. */
  const finishWithDefaults = async () => {
    try {
      await seedDefaultCategoriesAndTags();
      onComplete();
    } catch (error) {
      logError("Error seeding default data:", error);
      toast.info(
        "Setup Complete",
        "Some default categories and tags could not be created. You can add them later.",
      );
      onComplete();
    }
  };

  const startFresh = () => {
    setIsStarting(true);
    finishWithDefaults();
  };

  const restoreFromDrive = async () => {
    try {
      if (await useDriveStore.getState().connect()) {
        setStep("drive");
      }
    } catch (error) {
      logError("Could not connect Google Drive:", error);
      toast.error(
        "Could Not Connect",
        error instanceof Error ? error.message : "Please try again.",
      );
    }
  };

  const restoreFromFile = async () => {
    try {
      const uri = await pickBackupUri();
      if (!uri || !(await restoreWithPrompts(() => loadBackupFile(uri)))) {
        return;
      }
      await useSettingsStore.getState().loadSettings();
      await useNotificationStore.getState().loadPreferences();
      toast.success("Restore Complete", "Your data has been restored.");
      onComplete();
    } catch (error) {
      logError("Could not pick a backup file:", error);
      toast.error("Restore Failed", "Could not open the file picker.");
    }
  };

  const selectSource = async (source: RestoreSource) => {
    setBusySource(source);
    if (source === "drive") {
      await restoreFromDrive();
    } else {
      await restoreFromFile();
    }
    setBusySource(null);
  };

  return (
    <Animated.View
      key={step}
      entering={FadeIn.duration(220)}
      style={{ flex: 1, backgroundColor: theme.background }}
    >
      <StatusBar style={theme.isDark ? "light" : "dark"} />
      {step === "welcome" ? (
        <WelcomeStep
          isStarting={isStarting}
          onStartFresh={startFresh}
          onRestore={() => setStep("restore")}
        />
      ) : step === "restore" ? (
        <RestoreStep busy={busySource} onSelect={selectSource} onBack={goBack} />
      ) : (
        <DriveRestoreStep
          onRestored={() => onComplete()}
          onSkip={startFresh}
          isSkipping={isStarting}
          onBack={goBack}
        />
      )}
    </Animated.View>
  );
}
