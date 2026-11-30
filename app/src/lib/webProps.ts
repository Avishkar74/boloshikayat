import { Platform } from "react-native";

/** Attributes only the web build understands (lang, listbox roles, tabIndex ...), spread into a component: <Text {...web({ lang: "hi" })} />. */
export const web = (props: Record<string, unknown>): object => (Platform.OS === "web" ? props : {});
