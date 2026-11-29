import { Redirect, useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { Landing } from "../components/Landing";

// "/" is the landing page on the web; the app opens straight on Report (deep-link parameters such as
// the development ?injectAudio= hook are passed along).
export default function Index() {
  const params = useLocalSearchParams();
  if (Platform.OS === "web") return <Landing />;
  return <Redirect href={{ pathname: "/report", params }} />;
}
