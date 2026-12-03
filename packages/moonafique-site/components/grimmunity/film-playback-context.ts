"use client";

import { createContext } from "react";

export const FilmPlaybackContext = createContext<"auto" | "poster" | { manualSource: string }>("auto");
