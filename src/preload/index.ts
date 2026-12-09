import { contextBridge } from "electron";
import type { LatexAppApi } from "./api";

const api: LatexAppApi = { platform: process.platform };

contextBridge.exposeInMainWorld("latexApp", api);
