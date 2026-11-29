import { File } from "expo-file-system";
import { Platform } from "react-native";

// Reading a local file (recording or photo). Native uses expo-file-system; on the web the URI is a blob:
// URL from MediaRecorder or the file picker, which fetch() can read.

export async function readArrayBuffer(uri: string): Promise<ArrayBuffer> {
  if (Platform.OS === "web") return (await fetch(uri)).arrayBuffer();
  return new File(uri).arrayBuffer();
}

export async function readBase64(uri: string): Promise<string> {
  if (Platform.OS !== "web") return new File(uri).base64();
  const blob = await (await fetch(uri)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
