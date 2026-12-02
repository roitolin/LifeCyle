import { Platform } from "react-native";

export function isMobileAdminRestricted(role: unknown) {
  return Platform.OS !== "web" && (role === "admin" || role === "super_admin");
}
