import { Alert, Linking, Platform } from "react-native";
import * as ExpoImagePicker from "expo-image-picker";
import AsyncStorage from "@react-native-async-storage/async-storage";

const GALLERY_PROMPT_KEY = "@lifecycle/gallery-access-explained";
let galleryAccessExplained = false;
let galleryPrompt: Promise<boolean> | undefined;

function canceledResult(): ExpoImagePicker.ImagePickerResult {
  return { canceled: true, assets: null };
}

function showDeniedPermission(kind: "camera" | "photos", canAskAgain: boolean) {
  const label = kind === "camera" ? "Camera" : "Photo library";
  const message = kind === "camera"
    ? "LifeCycle needs camera access when you choose to take a photo."
    : "LifeCycle needs photo library access when you choose photos or videos to upload.";

  if (canAskAgain) {
    Alert.alert(label + " permission needed", message);
    return;
  }

  Alert.alert(
    label + " permission blocked",
    message + " You can allow it from your device settings.",
    [
      { text: "Not now", style: "cancel" },
      { text: "Open settings", onPress: () => void Linking.openSettings() },
    ],
  );
}

async function ensureCameraPermission() {
  const current = await ExpoImagePicker.getCameraPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) {
    showDeniedPermission("camera", false);
    return false;
  }

  const requested = await ExpoImagePicker.requestCameraPermissionsAsync();
  if (requested.granted) return true;
  showDeniedPermission("camera", requested.canAskAgain);
  return false;
}

async function ensurePhotoPermission() {
  const current = await ExpoImagePicker.getMediaLibraryPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) {
    showDeniedPermission("photos", false);
    return false;
  }

  const requested = await ExpoImagePicker.requestMediaLibraryPermissionsAsync();
  if (requested.granted) return true;
  showDeniedPermission("photos", requested.canAskAgain);
  return false;
}

function confirmAndroidGalleryAccess() {
  if (galleryAccessExplained) return Promise.resolve(true);
  galleryPrompt ??= (async () => {
    const saved = await AsyncStorage.getItem(GALLERY_PROMPT_KEY).catch(() => null);
    if (saved === "yes") {
      galleryAccessExplained = true;
      return true;
    }

    const confirmed = await new Promise<boolean>(resolve => {
      Alert.alert(
        "Choose photos or videos",
        "LifeCycle can access the photos and videos you select in your phone’s gallery.",
        [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: "Open gallery", onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
    if (confirmed) {
      galleryAccessExplained = true;
      await AsyncStorage.setItem(GALLERY_PROMPT_KEY, "yes").catch(() => undefined);
    }
    return confirmed;
  })().finally(() => {
    galleryPrompt = undefined;
  });
  return galleryPrompt;
}

export async function launchCameraAsync(
  options: ExpoImagePicker.ImagePickerOptions = {},
): Promise<ExpoImagePicker.ImagePickerResult> {
  // Expo's permission request is a no-op on web. Launch directly so browsers
  // retain the user gesture required to open their camera UI.
  if (Platform.OS === "web") return ExpoImagePicker.launchCameraAsync(options);
  if (!(await ensureCameraPermission())) return canceledResult();
  return ExpoImagePicker.launchCameraAsync(options);
}

export async function launchImageLibraryAsync(
  options: ExpoImagePicker.ImagePickerOptions = {},
): Promise<ExpoImagePicker.ImagePickerResult> {
  // The Android system picker grants access only to the selected files.
  if (Platform.OS === "android" && !(await confirmAndroidGalleryAccess())) return canceledResult();
  if (Platform.OS === "ios" && !(await ensurePhotoPermission())) return canceledResult();
  // Keep the web picker inside the original browser gesture.
  return ExpoImagePicker.launchImageLibraryAsync(options);
}
