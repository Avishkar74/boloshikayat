import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, space, type } from "../theme";

// Add photo from camera or gallery, thumbnails, remove (TRD 4.4). Upload happens on Confirm.

const MAX_PHOTOS = 3;
const OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: "images", quality: 0.6, exif: false };

export function PhotoPicker({ uris, onChange }: { uris: string[]; onChange: (uris: string[]) => void }) {
  const { t } = useTranslation();

  async function add(source: "camera" | "gallery") {
    // The gallery opens the system photo picker (Android 13+, iOS, a file chooser on the web), which needs no
    // permission, so a refused media permission can no longer silently block choosing a photo.
    try {
      if (source === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
      const res = source === "camera"
        ? await ImagePicker.launchCameraAsync(OPTIONS)
        : await ImagePicker.launchImageLibraryAsync({ ...OPTIONS, allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS - uris.length });
      if (!res.canceled) onChange([...uris, ...res.assets.map((a) => a.uri)].slice(0, MAX_PHOTOS));
    } catch {
      // the camera or gallery could not open (no camera on this device, picker killed): nothing to add
    }
  }

  return (
    <View>
      <View style={styles.row}>
        {uris.map((uri) => (
          <View key={uri}>
            <Image source={{ uri }} style={styles.thumb} accessibilityLabel={t("photo.thumbnail")} />
            <Pressable onPress={() => onChange(uris.filter((u) => u !== uri))} style={styles.remove}
              accessibilityRole="button" accessibilityLabel={t("photo.remove")} hitSlop={8}>
              <Text style={styles.removeText}>×</Text>
            </Pressable>
          </View>
        ))}
      </View>
      {uris.length < MAX_PHOTOS && (
        <View style={styles.row}>
          <Pressable style={styles.button} onPress={() => add("gallery")} accessibilityRole="button" accessibilityLabel={t("photo.gallery")}>
            <Text style={styles.buttonText}>🖼️ {t("photo.gallery")}</Text>
          </Pressable>
          <Pressable style={styles.button} onPress={() => add("camera")} accessibilityRole="button" accessibilityLabel={t("photo.camera")}>
            <Text style={styles.buttonText}>📷 {t("photo.camera")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space.sm, marginTop: space.sm, flexWrap: "wrap" },
  thumb: { width: 72, height: 72, borderRadius: radius.sm, backgroundColor: colors.border },
  remove: { position: "absolute", top: -6, right: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.text, alignItems: "center", justifyContent: "center" },
  removeText: { color: colors.onPrimary, fontSize: 16, lineHeight: 18, fontWeight: "700" },
  button: { minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, justifyContent: "center" },
  buttonText: { color: colors.primary, fontWeight: "600", fontSize: type.small },
});
