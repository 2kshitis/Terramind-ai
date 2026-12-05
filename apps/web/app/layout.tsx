import "./style.css";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ReactNode } from "react";
export default function Layout({children}:{children:ReactNode}) {
 return <html lang="en"><body>{children}</body></html>;
}
