export {};

declare global {
  interface GoogleCodeResponse {
    code?: string;
    error?: string;
    error_description?: string;
  }

  interface GoogleClientError {
    type: "popup_closed" | "popup_failed_to_open" | "unknown";
    message?: string;
  }

  interface GoogleCodeClientConfig {
    client_id: string;
    scope: string;
    ux_mode?: "popup" | "redirect";
    redirect_uri?: string;
    hd?: string;
    select_account?: boolean;
    callback: (response: GoogleCodeResponse) => void;
    error_callback?: (error: GoogleClientError) => void;
  }

  interface GoogleIdConfig {
    client_id: string;
    hd?: string;
    callback: (response: { credential?: string }) => void;
  }

  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: GoogleIdConfig) => void;
          prompt: () => void;
          renderButton: (el: HTMLElement, config: Record<string, unknown>) => void;
        };
        oauth2?: {
          initCodeClient: (config: GoogleCodeClientConfig) => {
            requestCode: () => void;
          };
        };
      };
    };
  }
}
