import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAI21S4gZoVIL24LT3H8Mwr4ZO63pmGlXw',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'nexabank-3a247.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'nexabank-3a247',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'nexabank-3a247.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '409449343042',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:409449343042:web:e36f7c3e58407cf1d9a5db',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-48JNFFX963',
};

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let analyticsInstance: Analytics | null = null;
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) {
        analyticsInstance = getAnalytics(app);
      }
    })
    .catch(() => {
      // Analytics is optional and may be unsupported in restricted environments
    });
}

export const getFirebaseAnalytics = (): Analytics | null => analyticsInstance;
