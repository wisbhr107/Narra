/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdentityButtonOptions {
  theme?: string;
  size?: string;
  text?: string;
  shape?: string;
  locale?: string;
  width?: number;
}

interface Window {
  google?: {
    accounts: {
      id: {
        initialize: (options: {
          client_id: string;
          callback: (response: GoogleCredentialResponse) => void;
        }) => void;
        renderButton: (element: HTMLElement, options: GoogleIdentityButtonOptions) => void;
        disableAutoSelect: () => void;
      };
    };
  };
}

declare module '*.png' {
  const src: string;
  export default src;
}

declare module '*.jpg' {
  const src: string;
  export default src;
}
