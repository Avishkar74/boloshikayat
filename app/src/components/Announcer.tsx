import { StyleSheet, Text, View } from "react-native";

/** Screen-reader-only message in a polite live region (WCAG 4.1.3). Change `message` to announce; empty says nothing. */
export function Announcer({ message }: { message: string }) {
  return (
    <View role="status" aria-live="polite" aria-atomic style={styles.hidden} pointerEvents="none">
      {message ? <Text>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({ hidden: { position: "absolute", width: 1, height: 1, overflow: "hidden", margin: -1, padding: 0 } });
