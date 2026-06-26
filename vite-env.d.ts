/// <reference types="vite/client" />

declare global {
  interface Window {
    controlLab?: {
      desktop: boolean;
      apiBase: string;
      platform: string;
    };
  }
}

export {};
