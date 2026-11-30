import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View } from "react-native";
import { hit, radii, spacing, tokens } from "../theme";
import { Button, Icon, useFocusRing, useIsRtl } from "../ui";
import { Pressable } from "react-native";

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
    <View style={styles.wrap}>
      {uris.length > 0 && (
        <View style={styles.row}>
          {uris.map((uri) => (
            <View key={uri}>
              <Image source={{ uri }} style={styles.thumb} accessibilityLabel={t("photo.thumbnail")} />
              <Remove label={t("photo.remove")} onPress={() => onChange(uris.filter((u) => u !== uri))} />
            </View>
          ))}
        </View>
      )}
      {uris.length < MAX_PHOTOS && (
        <View style={styles.row}>
          <Button label={t("photo.gallery")} icon="file" variant="secondary" onPress={() => { void add("gallery"); }} />
          <Button label={t("photo.camera")} icon="camera" variant="secondary" onPress={() => { void add("camera"); }} />
        </View>
      )}
    </View>
  );
}

/** A 44px target sitting on the thumbnail's corner; the visible disc stays small. */
function Remove({ label, onPress }: { label: string; onPress: () => void }) {
  const { handlers, ring } = useFocusRing();
  const rtl = useIsRtl(); // react-native-web does not flip start/end, so the corner is chosen here
  return (
    <Pressable {...handlers} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.remove, rtl ? { left: -hit.floor / 4 } : { right: -hit.floor / 4 }, ring]}>
      <View style={styles.disc}><Icon name="close" size={14} color={tokens.onPrimary} /></View>
    </Pressable>
  );
}

const THUMB = hit.large + spacing[4];
const styles = StyleSheet.create({
  wrap: { gap: spacing[2] },
  row: { flexDirection: "row", gap: spacing[2], flexWrap: "wrap" },
  thumb: { width: THUMB, height: THUMB, borderRadius: radii.field, backgroundColor: tokens.sunk },
  remove: { position: "absolute", top: -hit.floor / 4, width: hit.floor, height: hit.floor, alignItems: "center", justifyContent: "center" },
  disc: { width: spacing[6], height: spacing[6], borderRadius: radii.pill, backgroundColor: tokens.ink, alignItems: "center", justifyContent: "center" },
});
