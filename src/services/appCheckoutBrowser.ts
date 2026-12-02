import { Linking, Platform } from 'react-native';
import { openAuthSessionAsync } from 'expo-web-browser';

export const canReturnToApp = Platform.OS !== 'web';

export async function openAppCheckout(url: string) {
  if (!canReturnToApp) {
    await Linking.openURL(url);
    return;
  }
  await openAuthSessionAsync(url, 'lifecycle://payment-return');
}
