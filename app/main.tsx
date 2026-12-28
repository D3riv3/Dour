import { createRoot } from "react-dom/client";
import "@fontsource-variable/vazirmatn";
import "@fontsource/amiri/arabic-700.css";
import "./globals.css";
import Mini from "./mini";
import Page from "./page";
createRoot(document.getElementById("app")!).render(
  location.pathname.replace(/\/$/, "") === "/mini" ? <Mini /> : <Page />,
);
