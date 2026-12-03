import { useState } from "react";
import { Image, type ImageStyle, type StyleProp } from "react-native";
import { getDefaultProfileImage, type UserGender } from "@/utils/defaultProfileImage";

type ChatAvatarProps = {
  photoUrl: string | null;
  gender?: UserGender;
  size: number;
  style?: StyleProp<ImageStyle>;
  accessibilityLabel?: string;
};

export default function ChatAvatar({ photoUrl, gender, size, style, accessibilityLabel }: ChatAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const source = photoUrl && photoUrl !== failedUrl ? { uri: photoUrl } : getDefaultProfileImage(gender);

  return (
    <Image
      source={source}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#eef2ef" }, style]}
      resizeMode="cover"
      onError={() => setFailedUrl(photoUrl)}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
