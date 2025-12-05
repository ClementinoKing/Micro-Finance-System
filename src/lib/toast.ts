import { toast as sonnerToast } from 'sonner';

/**
 * Toast notification utility
 * Provides a simple API for displaying toast notifications
 */
export const toast = {
  /**
   * Display a success toast (green)
   */
  success: (message: string, description?: string) => {
    return sonnerToast.success(message, {
      description,
      duration: 4000,
    });
  },

  /**
   * Display an error toast (red)
   */
  error: (message: string, description?: string) => {
    return sonnerToast.error(message, {
      description,
      duration: 5000,
    });
  },

  /**
   * Display a warning toast (yellow/orange)
   */
  warning: (message: string, description?: string) => {
    return sonnerToast.warning(message, {
      description,
      duration: 4000,
    });
  },

  /**
   * Display an info toast (blue)
   */
  info: (message: string, description?: string) => {
    return sonnerToast.info(message, {
      description,
      duration: 4000,
    });
  },
};

